import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SkillMenu from './SkillMenu.jsx'

const SKILLS = [
  { id: 1, name: 'triage-ticket', description: 'Triage a support ticket' },
  { id: 2, name: 'trace-order' },
]
const BOT_SKILL = { id: 1, name: 'refund-reply', description: 'Answer a refund request.', isBotSkill: true }

describe('SkillMenu', () => {
  it('tells the user when nothing matches', () => {
    render(<SkillMenu groups={[]} activeIndex={0} onSelect={vi.fn()} />)

    expect(screen.getByText('No matching skills')).toBeInTheDocument()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('lists the skills of a single group with their descriptions and no title', () => {
    render(
      <SkillMenu
        groups={[{ key: 'user', title: null, offset: 0, skills: SKILLS }]}
        activeIndex={0}
        onSelect={vi.fn()}
      />
    )

    expect(screen.getByText('/triage-ticket')).toBeInTheDocument()
    expect(screen.getByText('Triage a support ticket')).toBeInTheDocument()
    expect(screen.getByText('/trace-order')).toBeInTheDocument()
    expect(screen.queryByText('Your skills')).not.toBeInTheDocument()
  })

  it('shows each group under its title, the skills of the bot first', () => {
    const groups = [
      { key: 'bot', title: "This bot's skills", offset: 0, skills: [BOT_SKILL] },
      { key: 'user', title: 'Your skills', offset: 1, skills: SKILLS },
    ]
    render(<SkillMenu groups={groups} activeIndex={0} onSelect={vi.fn()} />)

    const [botGroup, userGroup] = screen.getAllByRole('group')
    expect(botGroup).toHaveAccessibleName("This bot's skills")
    expect(within(botGroup).getByRole('option')).toHaveTextContent('/refund-reply')
    expect(userGroup).toHaveAccessibleName('Your skills')
    expect(
      within(userGroup)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['/triage-ticketTriage a support ticket', '/trace-order'])
  })

  it('marks the active option counting across the groups', () => {
    const groups = [
      { key: 'bot', title: "This bot's skills", offset: 0, skills: [BOT_SKILL] },
      { key: 'user', title: 'Your skills', offset: 1, skills: SKILLS },
    ]
    render(<SkillMenu groups={groups} activeIndex={2} onSelect={vi.fn()} />)

    const options = screen.getAllByRole('option')
    expect(options.map(option => option.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true'])
    expect(options[2]).toHaveClass('skill-menu__item--active')
  })

  it('scrolls the active option into view when the arrows move to it', () => {
    const groups = [
      { key: 'bot', title: "This bot's skills", offset: 0, skills: [BOT_SKILL] },
      { key: 'user', title: 'Your skills', offset: 1, skills: SKILLS },
    ]
    const { rerender } = render(<SkillMenu groups={groups} activeIndex={0} onSelect={vi.fn()} />)
    Element.prototype.scrollIntoView.mockClear()

    rerender(<SkillMenu groups={groups} activeIndex={2} onSelect={vi.fn()} />)

    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(Element.prototype.scrollIntoView.mock.contexts[0]).toBe(screen.getAllByRole('option')[2])
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('takes the class its place on the page needs', () => {
    render(<SkillMenu groups={[]} activeIndex={0} onSelect={vi.fn()} className="composer__skill-menu" />)

    expect(screen.getByRole('listbox', { name: 'Skills' })).toHaveClass('skill-menu', 'composer__skill-menu')
  })

  it('selects a skill without stealing focus from the textarea', async () => {
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(
      <SkillMenu
        groups={[{ key: 'user', title: null, offset: 0, skills: SKILLS }]}
        activeIndex={0}
        onSelect={onSelect}
      />
    )

    await user.click(screen.getByText('/trace-order'))

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(SKILLS[1])
  })
})
