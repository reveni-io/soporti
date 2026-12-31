import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import UserMessage from './UserMessage.jsx'

vi.mock('../../SkillBadge/SkillBadge.jsx', () => ({
  default: ({ skill }) => <span data-testid="skill-badge">{skill.name}</span>,
}))

describe('UserMessage', () => {
  it('renders the question', () => {
    const { container } = render(<UserMessage message={{ role: 'user', content: 'How do refunds work?' }} />)

    expect(screen.getByText('How do refunds work?')).toBeInTheDocument()
    expect(container.querySelector('.message--user')).toBeInTheDocument()
  })

  it('renders a badge per invoked skill', () => {
    render(
      <UserMessage
        message={{ role: 'user', content: 'go', skills: [{ id: 1, name: 'triage' }, { name: 'trace' }] }}
        token="tok"
      />
    )

    expect(screen.getAllByTestId('skill-badge').map(node => node.textContent)).toEqual(['triage', 'trace'])
  })

  it('shows only the files of a message sent without text, with no empty bubble', () => {
    const { container } = render(
      <UserMessage message={{ role: 'user', content: '', attachments: [{ name: 'notes.pdf', text: 'Rules' }] }} />
    )

    expect(screen.getByText('notes.pdf')).toBeInTheDocument()
    expect(container.querySelector('.message__bubble')).not.toBeInTheDocument()
  })

  it('renders no badges when no skill was invoked', () => {
    render(<UserMessage message={{ role: 'user', content: 'go' }} />)

    expect(screen.queryByTestId('skill-badge')).not.toBeInTheDocument()
  })

  it('highlights the bots the user mentioned inside the text', () => {
    const { container } = render(
      <UserMessage
        message={{
          role: 'user',
          content: 'Send the summary to @Legal and @Payments',
          mentions: [
            { botId: 4, name: 'Legal' },
            { botId: 5, name: 'Payments' },
          ],
        }}
      />
    )

    const chips = [...container.querySelectorAll('.message__mention')].map(chip => chip.textContent)
    expect(chips).toEqual(['@Legal', '@Payments'])
    expect(container.querySelector('.message__bubble--user')).toHaveTextContent(
      'Send the summary to @Legal and @Payments'
    )
  })

  it('leaves an @ name the user did not pick from the menu as plain text', () => {
    const { container } = render(<UserMessage message={{ role: 'user', content: 'Write to @Legal' }} />)

    expect(container.querySelector('.message__mention')).not.toBeInTheDocument()
    expect(screen.getByText('Write to @Legal')).toBeInTheDocument()
  })

  it('loads the image of an attached screenshot with the user token', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ image: 'data:image/png;base64,AQID' }) })
    const imageId = '22222222-2222-4222-8222-222222222222'

    render(
      <UserMessage
        message={{ role: 'user', content: 'what is this?', attachments: [{ name: 'error.png', imageId }] }}
        token="tok"
      />
    )

    expect(await screen.findByAltText('error.png')).toHaveAttribute('src', 'data:image/png;base64,AQID')
    expect(global.fetch).toHaveBeenCalledWith(
      `/api/attachments/images/${imageId}`,
      expect.objectContaining({ headers: { Authorization: 'Bearer tok' } })
    )
  })
})
