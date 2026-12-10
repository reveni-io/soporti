import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotMentionMenu from './BotMentionMenu.jsx'

const LEGAL = { id: 4, name: 'Legal', description: 'Answers the disputes.', avatarSeed: 'legal' }
const PAYMENTS = { id: 5, name: 'Payments', description: '', avatarSeed: 'payments' }

describe('BotMentionMenu', () => {
  it('lists each bot with its avatar, its mention and its description', () => {
    const { container } = render(<BotMentionMenu bots={[LEGAL, PAYMENTS]} activeIndex={0} onSelect={vi.fn()} />)

    const options = screen.getAllByRole('option')
    expect(options.map(option => option.textContent)).toEqual(['@LegalAnswers the disputes.', '@Payments'])
    expect(container.querySelectorAll('svg.bot-avatar')).toHaveLength(2)
    expect(screen.getByRole('listbox', { name: 'Bots to mention' })).toHaveClass('bot-mention-menu')
  })

  it('marks the highlighted bot', () => {
    render(<BotMentionMenu bots={[LEGAL, PAYMENTS]} activeIndex={1} onSelect={vi.fn()} />)

    expect(screen.getByRole('option', { name: /@Legal/ })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('option', { name: /@Payments/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /@Payments/ })).toHaveClass('bot-mention-menu__item--active')
  })

  it('hands over the bot that was clicked', async () => {
    const onSelect = vi.fn()
    const user = userEvent.setup()
    render(<BotMentionMenu bots={[LEGAL, PAYMENTS]} activeIndex={0} onSelect={onSelect} />)

    await user.click(screen.getByRole('option', { name: /@Payments/ }))

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(PAYMENTS)
  })

  it('takes the placement class of the field it opens from', () => {
    render(<BotMentionMenu bots={[LEGAL]} activeIndex={0} onSelect={vi.fn()} className="composer__mention-menu" />)

    expect(screen.getByRole('listbox')).toHaveClass('bot-mention-menu', 'composer__mention-menu')
  })
})
