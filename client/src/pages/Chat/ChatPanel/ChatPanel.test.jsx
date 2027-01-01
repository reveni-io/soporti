import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChatPanel from './ChatPanel.jsx'

vi.mock('../../../common/Message/Message.jsx', async () => {
  const { useState } = await import('react')

  function MessageStub({ message }) {
    const [rated, setRated] = useState(false)

    return (
      <div data-testid="message">
        {message.content || 'assistant'}
        <button onClick={() => setRated(true)}>{rated ? 'Rated' : 'Rate'}</button>
      </div>
    )
  }

  return { default: MessageStub }
})

const INTEGRATIONS = [
  { id: 'github', name: 'GitHub', description: 'Explore repositories', selectable: false },
  { id: 'notion', name: 'Notion', description: 'Search Notion', selectable: true },
  { id: 'sentry', name: 'Sentry', description: 'Inspect errors', selectable: false },
]

const defaultProps = {
  messages: [],
  isLoading: false,
  onSend: vi.fn(),
  onStop: vi.fn(),
  hasSourcesSelected: true,
  onOpenSidebar: vi.fn(),
  onShare: vi.fn(),
  integrations: INTEGRATIONS,
  token: 'test-token',
}

function skillReads() {
  return global.fetch.mock.calls.filter(([url]) => String(url).includes('/skills')).map(([url]) => url)
}

describe('ChatPanel', () => {
  function mockApi({ stats, attachment, botSkills = [] } = {}) {
    global.fetch = vi.fn(url => {
      const u = String(url)
      if (u.includes('/skills')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ skills: botSkills }) })
      }
      if (u.includes('/api/stats')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ stats: stats ?? null }) })
      }
      if (u.includes('/api/attachments')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ attachment }) })
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          integrations: [
            { id: 'github', name: 'GitHub', description: 'Explore repositories', selectable: false },
            { id: 'notion', name: 'Notion', description: 'Search Notion', selectable: true },
            { id: 'sentry', name: 'Sentry', description: 'Inspect errors', selectable: false },
          ],
        }),
      })
    })
  }

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.setItem('soportiTourSeen', '1')
    mockApi()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.removeItem('soporti_snowfall')
  })

  it('renders empty state when no messages', () => {
    render(<ChatPanel {...defaultProps} />)
    expect(screen.getByRole('heading', { name: 'New chat' })).toBeInTheDocument()
    expect(screen.getByText('Ask Soporti anything')).toBeInTheDocument()
  })

  it('titles the topbar with the first question of the conversation', () => {
    const messages = [
      { role: 'user', content: 'Why did the payout fail?' },
      { role: 'assistant', content: 'The IBAN was rejected.' },
    ]
    render(<ChatPanel {...defaultProps} messages={messages} />)

    expect(screen.getByRole('heading', { name: 'Why did the payout fail?' })).toBeInTheDocument()
  })

  it('expands the collapsed sidebar from the topbar', async () => {
    const onExpandSidebar = vi.fn()
    const user = userEvent.setup()
    render(<ChatPanel {...defaultProps} isSidebarCollapsed onExpandSidebar={onExpandSidebar} />)

    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }))

    expect(onExpandSidebar).toHaveBeenCalledTimes(1)
  })

  it('shows configured integrations in the empty state', async () => {
    render(<ChatPanel {...defaultProps} />)
    await waitFor(() => {
      expect(screen.getByText('GitHub')).toBeInTheDocument()
    })
    expect(screen.getByText('Notion')).toBeInTheDocument()
    expect(screen.getByText('Sentry')).toBeInTheDocument()
  })

  it('renders no integration chips when there are no integrations', () => {
    const { container } = render(<ChatPanel {...defaultProps} integrations={[]} />)
    expect(container.querySelector('.chat__capabilities')).toBeNull()
    expect(screen.getByText('Ask Soporti anything')).toBeInTheDocument()
  })

  describe('example questions', () => {
    it('shows a sample of example questions for the configured integrations', async () => {
      const { container } = render(<ChatPanel {...defaultProps} />)
      await waitFor(() => {
        expect(container.querySelectorAll('.chat__examples button')).toHaveLength(4)
      })
    })

    it('fills the input instead of sending when an example is clicked', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} onSend={onSend} />)

      await waitFor(() => {
        expect(container.querySelectorAll('.chat__examples button').length).toBeGreaterThan(0)
      })
      const example = container.querySelector('.chat__examples button')
      await user.click(example)

      expect(onSend).not.toHaveBeenCalled()
      expect(screen.getByPlaceholderText(/ask/i)).toHaveValue(example.textContent)
    })

    it('still shows untagged examples when the integrations fetch fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))
      render(<ChatPanel {...defaultProps} />)
      await waitFor(() => expect(global.fetch).toHaveBeenCalled())
      expect(screen.getByText('What tools and data do you have access to?')).toBeInTheDocument()
    })
  })

  describe('stats', () => {
    it('shows stat tiles in the empty state', async () => {
      mockApi({ stats: { windowDays: 7, conversations: 12900, activeUsers: 9 } })
      render(<ChatPanel {...defaultProps} />)

      await waitFor(() => {
        expect(screen.getByText('Conversations this week')).toBeInTheDocument()
      })
      expect(screen.getByText('12.9K')).toBeInTheDocument()
      expect(screen.getByText('Teammates this week')).toBeInTheDocument()
      expect(screen.getByText('9')).toBeInTheDocument()
    })

    it('hides tiles whose value is zero or unavailable', async () => {
      mockApi({ stats: { windowDays: 7, conversations: 0, activeUsers: 4 } })
      render(<ChatPanel {...defaultProps} />)

      await waitFor(() => {
        expect(screen.getByText('Teammates this week')).toBeInTheDocument()
      })
      expect(screen.queryByText('Conversations this week')).not.toBeInTheDocument()
    })

    it('hides the stats row when the fetch fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))
      const { container } = render(<ChatPanel {...defaultProps} />)
      await waitFor(() => expect(global.fetch).toHaveBeenCalled())
      expect(container.querySelector('.chat__stats')).toBeNull()
    })
  })

  it('renders messages', () => {
    const messages = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', parts: [{ type: 'text', content: 'Hi' }] },
    ]
    render(<ChatPanel {...defaultProps} messages={messages} />)
    expect(screen.getAllByTestId('message')).toHaveLength(2)
  })

  it('sends message on Enter', async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    render(<ChatPanel {...defaultProps} onSend={onSend} />)

    const textarea = screen.getByPlaceholderText(/ask/i)
    await user.type(textarea, 'Hello world')
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('Hello world', { skills: [], mentions: [], attachments: [] })
  })

  it('can toggle snowfall without losing the draft or submitting it', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    const { container } = render(<ChatPanel {...defaultProps} onSend={onSend} />)
    const input = screen.getByRole('textbox')
    const toggle = screen.getByRole('button', { name: 'Snowfall', pressed: true })

    await user.type(input, 'Check order 204')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(container.querySelector('.snowfall')).not.toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.snowfall')).toBeInTheDocument()
    expect(input).toHaveValue('Check order 204')
    expect(onSend).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith('Check order 204', { skills: [], mentions: [], attachments: [] })
  })

  it('uploads an attached file, sends it with the message and empties the composer', async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    const attachment = { name: 'spec.pdf', text: 'API body', truncated: false }
    mockApi({ attachment })
    render(<ChatPanel {...defaultProps} onSend={onSend} />)

    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF-1.4'], 'spec.pdf', { type: 'application/pdf' })
    )
    await screen.findByText(/spec\.pdf/)

    await user.type(screen.getByPlaceholderText(/ask/i), 'summarize it')
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('summarize it', { skills: [], mentions: [], attachments: [attachment] })
    expect(screen.queryByText(/spec\.pdf/)).not.toBeInTheDocument()
  })

  it('refuses to send while an attachment is still uploading', async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    let resolveUpload
    global.fetch = vi.fn(url => {
      if (String(url).includes('/api/attachments')) return new Promise(resolve => (resolveUpload = resolve))
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ stats: null }) })
    })
    render(<ChatPanel {...defaultProps} onSend={onSend} />)

    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF-1.4'], 'spec.pdf', { type: 'application/pdf' })
    )
    await user.type(screen.getByPlaceholderText(/ask/i), 'summarize it')
    await user.keyboard('{Enter}')

    expect(onSend).not.toHaveBeenCalled()

    await act(async () => {
      resolveUpload({
        ok: true,
        status: 200,
        json: async () => ({ attachment: { name: 'spec.pdf', text: 'API body', truncated: false } }),
      })
    })
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('summarize it', {
      skills: [],
      mentions: [],
      attachments: [{ name: 'spec.pdf', text: 'API body', truncated: false }],
    })
  })

  it('drops a staged attachment when the conversation changes', async () => {
    const user = userEvent.setup()
    mockApi({ attachment: { name: 'spec.pdf', text: 'API body', truncated: false } })
    const { rerender } = render(<ChatPanel {...defaultProps} conversationKey={0} />)

    await user.upload(
      screen.getByLabelText('Attach files'),
      new File(['%PDF-1.4'], 'spec.pdf', { type: 'application/pdf' })
    )
    await screen.findByText(/spec\.pdf/)

    rerender(<ChatPanel {...defaultProps} conversationKey={1} />)

    expect(screen.queryByText(/spec\.pdf/)).not.toBeInTheDocument()
  })

  it('prefills the composer and attaches the files shared from another app', async () => {
    const onSend = vi.fn()
    const onSharedContentRead = vi.fn()
    const user = userEvent.setup()
    const attachment = { name: 'spec.pdf', text: 'API body', truncated: false }
    mockApi({ attachment })
    vi.stubGlobal('caches', {
      match: vi.fn(async path => {
        if (path === '/share-target/payload') {
          return {
            json: async () => ({
              title: '',
              text: 'Why was this refund rejected?',
              url: '',
              files: [{ name: 'spec.pdf', type: 'application/pdf', path: '/share-target/files/0' }],
            }),
          }
        }
        return { blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }) }
      }),
      delete: vi.fn().mockResolvedValue(true),
    })

    render(<ChatPanel {...defaultProps} onSend={onSend} isShared onSharedContentRead={onSharedContentRead} />)

    await screen.findByText(/spec\.pdf/)
    expect(screen.getByPlaceholderText(/ask/i)).toHaveValue('Why was this refund rejected?')
    expect(onSharedContentRead).toHaveBeenCalledTimes(1)
    const uploads = global.fetch.mock.calls.filter(([url]) => String(url).includes('/api/attachments'))
    expect(uploads).toHaveLength(1)

    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('Why was this refund rejected?', {
      skills: [],
      mentions: [],
      attachments: [attachment],
    })
  })

  it('keeps no trace of what the reader did to a message when another conversation is opened', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <ChatPanel {...defaultProps} conversationKey="chat-1" messages={[{ role: 'user', content: 'first' }]} />
    )

    await user.click(screen.getByRole('button', { name: 'Rate' }))
    expect(screen.getByRole('button', { name: 'Rated' })).toBeInTheDocument()

    rerender(
      <ChatPanel {...defaultProps} conversationKey="chat-2" messages={[{ role: 'user', content: 'another one' }]} />
    )

    expect(screen.getByRole('button', { name: 'Rate' })).toBeInTheDocument()
  })

  it('drops the draft when another conversation is opened', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<ChatPanel {...defaultProps} conversationKey="chat-1" />)

    await user.type(screen.getByPlaceholderText(/ask/i), 'half written question')

    rerender(<ChatPanel {...defaultProps} conversationKey="chat-2" />)

    expect(screen.getByPlaceholderText(/ask/i)).toHaveValue('')
  })

  it('does not send empty message', async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    render(<ChatPanel {...defaultProps} onSend={onSend} />)

    const textarea = screen.getByPlaceholderText(/ask/i)
    await user.click(textarea)
    await user.keyboard('{Enter}')

    expect(onSend).not.toHaveBeenCalled()
  })

  it('starts with the question it was handed already typed, ready to send', async () => {
    const onSend = vi.fn()
    const user = userEvent.setup()
    render(<ChatPanel {...defaultProps} onSend={onSend} initialQuestion="why did that refund fail?" />)

    expect(screen.getByPlaceholderText(/ask/i)).toHaveValue('why did that refund fail?')

    await user.click(screen.getByTitle('Send'))
    expect(onSend).toHaveBeenCalledWith('why did that refund fail?', { skills: [], mentions: [], attachments: [] })
  })

  it('starts with an empty composer when no question was handed over', () => {
    render(<ChatPanel {...defaultProps} />)
    expect(screen.getByPlaceholderText(/ask/i)).toHaveValue('')
  })

  it('shows share button when messages exist', () => {
    const messages = [{ role: 'user', content: 'Hi' }]
    render(<ChatPanel {...defaultProps} messages={messages} />)
    expect(screen.getByTitle(/share/i)).toBeInTheDocument()
  })

  it('disables input when no sources selected', () => {
    render(<ChatPanel {...defaultProps} hasSourcesSelected={false} />)
    const textarea = screen.getByPlaceholderText(/select/i)
    expect(textarea).toBeDisabled()
  })

  describe('tour', () => {
    it('auto-opens on first visit and remembers it was seen', async () => {
      localStorage.removeItem('soportiTourSeen')
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} />)

      expect(screen.getByText('Meet Soporti')).toBeInTheDocument()

      await user.click(screen.getByLabelText('Close tour'))
      expect(screen.queryByText('Meet Soporti')).not.toBeInTheDocument()
      expect(localStorage.getItem('soportiTourSeen')).toBe('1')
    })

    it('does not auto-open when already seen', () => {
      render(<ChatPanel {...defaultProps} />)
      expect(screen.queryByText('Meet Soporti')).not.toBeInTheDocument()
    })

    it('opens from the topbar button', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} />)

      await user.click(screen.getByText('What can I ask?'))
      expect(screen.getByText('Meet Soporti')).toBeInTheDocument()
    })

    it('fills the input when a tour example is clicked', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} />)

      await user.click(screen.getByText('What can I ask?'))
      for (let i = 0; i < 10 && !screen.queryByText('Ask how the product works'); i++) {
        await user.click(screen.getByText('Next'))
      }

      const example = 'How are webhook deliveries retried when the receiving server is down?'
      await user.click(within(screen.getByRole('dialog')).getByText(example))
      expect(screen.queryByText('Ask how the product works')).not.toBeInTheDocument()
      expect(screen.getByPlaceholderText(/ask/i)).toHaveValue(example)
    })
  })

  describe('skill autocomplete', () => {
    const SKILLS = [
      { id: 1, name: 'bug-triage', description: 'Ask for repro steps' },
      { id: 2, name: 'bug-report', description: 'Draft a bug report' },
      { id: 3, name: 'refund-policy', description: null },
    ]

    it('does not open the menu when the user has no skills', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={[]} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/')

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('opens the menu and lists all skills on a bare "/"', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/')

      expect(screen.getByRole('listbox')).toBeInTheDocument()
      expect(screen.getAllByRole('option')).toHaveLength(3)
    })

    it('filters skills by the typed prefix', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-t')

      const options = screen.getAllByRole('option')
      expect(options).toHaveLength(1)
      expect(options[0]).toHaveTextContent('bug-triage')
    })

    it('shows a "no matching skills" state when nothing matches', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/zzz')

      expect(screen.getByText('No matching skills')).toBeInTheDocument()
    })

    it('sends the literal text on Enter when nothing matches', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/zzz')
      expect(screen.getByText('No matching skills')).toBeInTheDocument()

      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('/zzz', { skills: [], mentions: [], attachments: [] })
    })

    it('closes the menu once the input no longer matches a bare slash command', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-triage')
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      await user.type(textarea, ' please help')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('selects a skill by clicking it, completing the command in the input and highlighting it', async () => {
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-t')
      await user.click(screen.getByText(/bug-triage/))

      expect(textarea).toHaveValue('/bug-triage ')
      expect(container.querySelector('.composer__command')).toHaveTextContent('/bug-triage')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

      await user.clear(textarea)
      expect(container.querySelector('.composer__command')).toBeNull()
    })

    it('navigates with arrow keys and selects the highlighted skill with Enter', async () => {
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug')
      expect(screen.getAllByRole('option')).toHaveLength(2)

      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

      expect(container.querySelector('.composer__command')).toHaveTextContent('/bug-report')
      expect(textarea).toHaveValue('/bug-report ')
    })

    it('closes the menu on Escape without changing the input', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-t')
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      await user.keyboard('{Escape}')

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(textarea).toHaveValue('/bug-t')
    })

    it('sends the invoked skill id on submit, stripping the command, and resets after sending', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-t')
      await user.click(screen.getByText(/bug-triage/))
      await user.type(textarea, 'my question')
      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('my question', {
        skills: [{ id: 1, name: 'bug-triage' }],
        mentions: [],
        attachments: [],
      })
      expect(textarea).toHaveValue('')
      expect(container.querySelector('.composer__command')).toBeNull()
    })

    it('invokes a skill typed manually as a full command with a message', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-triage Alert component')

      expect(container.querySelector('.composer__command')).toHaveTextContent('/bug-triage')
      expect(container.querySelector('.composer__highlight').textContent).toBe('/bug-triage Alert component')

      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('Alert component', {
        skills: [{ id: 1, name: 'bug-triage' }],
        mentions: [],
        attachments: [],
      })
    })

    it('does not highlight an unknown command', async () => {
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/zzz hello')

      expect(container.querySelector('.composer__highlight')).toBeNull()
      expect(textarea).not.toHaveClass('composer__input--overlaid')
    })

    it('does not send when only the command is typed', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/bug-triage ')
      await user.keyboard('{Enter}')

      expect(onSend).not.toHaveBeenCalled()
      expect(screen.getByTitle('Send')).toBeDisabled()
    })

    it('sends an unknown command literally without a skill', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/zzz hello')
      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('/zzz hello', { skills: [], mentions: [], attachments: [] })
    })

    it('picks up skills that arrive after mount', async () => {
      const user = userEvent.setup()
      const { rerender } = render(<ChatPanel {...defaultProps} skills={[]} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

      rerender(<ChatPanel {...defaultProps} skills={[{ id: 1, name: 'bug-triage', description: null }]} />)

      expect(screen.getByRole('listbox')).toBeInTheDocument()
      expect(screen.getByText(/bug-triage/)).toBeInTheDocument()
    })

    it('sends an empty skill list when no skill is attached', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} skills={SKILLS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, 'just a question')
      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('just a question', { skills: [], mentions: [], attachments: [] })
    })
  })

  describe('skill autocomplete in the chat of a bot', () => {
    const BOT = { id: 3, name: 'Ticket triager', description: 'Reviews the new tickets.', avatarSeed: 'seed-3' }
    const USER_SKILLS = [
      { id: 1, name: 'bug-triage', description: 'Ask for repro steps' },
      { id: 2, name: 'refund-reply', description: 'My own refund reply' },
    ]
    const BOT_SKILLS = [
      { id: 8, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' },
    ]

    it('lists the skills of the bot under their title before those of the user', async () => {
      mockApi({ botSkills: BOT_SKILLS })
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bot={BOT} skills={USER_SKILLS} />)
      await waitFor(() => expect(skillReads()).toEqual(['/api/bots/3/skills']))

      await user.type(screen.getByPlaceholderText(/ask/i), '/')

      const [botGroup, userGroup] = await screen.findAllByRole('group')
      expect(botGroup).toHaveAccessibleName("This bot's skills")
      expect(within(botGroup).getByRole('option')).toHaveTextContent('/refund-replyAnswer a refund request.')
      expect(userGroup).toHaveAccessibleName('Your skills')
      expect(
        within(userGroup)
          .getAllByRole('option')
          .map(option => option.textContent)
      ).toEqual(['/bug-triageAsk for repro steps'])
    })

    it('sends the skill of the bot picked from the menu', async () => {
      mockApi({ botSkills: BOT_SKILLS })
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bot={BOT} skills={USER_SKILLS} onSend={onSend} />)
      await waitFor(() => expect(skillReads()).toEqual(['/api/bots/3/skills']))

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '/')
      await screen.findAllByRole('group')
      await user.keyboard('{Enter}')
      await user.type(textarea, 'order 123{Enter}')

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('order 123', {
        skills: [{ name: 'refund-reply', isBotSkill: true }],
        mentions: [],
        attachments: [],
      })
    })

    it('never asks for the skills of a bot in the normal chat', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} skills={USER_SKILLS} />)

      await user.type(screen.getByPlaceholderText(/ask/i), '/')

      expect(screen.queryAllByRole('group')).toHaveLength(1)
      expect(screen.getAllByRole('option')).toHaveLength(2)
      expect(global.fetch.mock.calls.some(([url]) => String(url).includes('/skills'))).toBe(false)
    })
  })

  describe('bot mentions', () => {
    const LEGAL = { id: 4, name: 'Legal', description: 'Answers the disputes.', avatarSeed: 'legal' }
    const PAYMENTS = { id: 5, name: 'Payments', description: 'Checks the payouts.', avatarSeed: 'payments' }
    const TRIAGER = { id: 3, name: 'Ticket triager', description: 'Reviews the new tickets.', avatarSeed: 'seed-3' }
    const BOTS = [TRIAGER, LEGAL, PAYMENTS]

    it('never opens the menu when the user has no bots', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bots={[]} />)

      await user.type(screen.getByPlaceholderText(/ask/i), 'Send this to @')

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('lists the bots matching what follows the @, picks one with the keyboard and sends its id', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} bots={BOTS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, 'Send the summary to @')
      expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
        '@Ticket triagerReviews the new tickets.',
        '@LegalAnswers the disputes.',
        '@PaymentsChecks the payouts.',
      ])

      await user.type(textarea, 'g')
      expect(screen.getAllByRole('option')).toHaveLength(2)
      await user.keyboard('{ArrowDown}{Enter}')

      expect(textarea).toHaveValue('Send the summary to @Legal ')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

      await user.type(textarea, 'today')
      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('Send the summary to @Legal today', {
        skills: [],
        mentions: [{ botId: 4, name: 'Legal' }],
        attachments: [],
      })
    })

    it('picks a bot with the mouse', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bots={BOTS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, 'Ask @pay')
      await user.click(screen.getByRole('option', { name: /@Payments/ }))

      expect(textarea).toHaveValue('Ask @Payments ')
      expect(textarea).toHaveFocus()
    })

    it('replaces the name typed in the middle of the text and leaves the caret after the mention', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bots={BOTS} initialQuestion="Ask  about the refund" />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, '@le', { initialSelectionStart: 4, initialSelectionEnd: 4 })
      await user.keyboard('{Enter}')

      expect(textarea).toHaveValue('Ask @Legal about the refund')
      expect(textarea.selectionStart).toBe(11)
    })

    it('does not offer the bot whose chat is open', async () => {
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bots={BOTS} bot={TRIAGER} />)

      await user.type(screen.getByPlaceholderText(/ask/i), '@')

      expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
        '@LegalAnswers the disputes.',
        '@PaymentsChecks the payouts.',
      ])
    })

    it('closes the menu on Escape and sends nothing for a mention typed by hand', async () => {
      const onSend = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} onSend={onSend} bots={BOTS} />)

      const textarea = screen.getByPlaceholderText(/ask/i)
      await user.type(textarea, 'Ask @Legal')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('Ask @Legal', { skills: [], mentions: [], attachments: [] })
    })
  })

  describe('scrolling', () => {
    function stubViewportMetrics(viewport) {
      Object.defineProperty(viewport, 'scrollHeight', { configurable: true, get: () => 1000 })
      Object.defineProperty(viewport, 'clientHeight', { configurable: true, get: () => 300 })
    }

    it('scrolls back to the bottom when another conversation is opened after scrolling up', async () => {
      const { container, rerender } = render(
        <ChatPanel {...defaultProps} messages={[{ role: 'user', content: 'first' }]} conversationKey={1} />
      )

      const viewport = container.querySelector('.chat__messages')
      stubViewportMetrics(viewport)
      viewport.scrollTop = 0
      fireEvent.scroll(viewport)

      rerender(
        <ChatPanel {...defaultProps} messages={[{ role: 'user', content: 'another one' }]} conversationKey={2} />
      )

      await waitFor(() => expect(viewport.scrollTop).toBe(1000))
    })

    it('offers no way back to the latest message while the reader is at the live edge', () => {
      render(<ChatPanel {...defaultProps} messages={[{ role: 'user', content: 'first' }]} />)

      expect(screen.queryByRole('button', { name: /jump to latest/i })).not.toBeInTheDocument()
    })

    it('offers a way back to the latest message once the reader scrolls up', () => {
      const { container } = render(<ChatPanel {...defaultProps} messages={[{ role: 'user', content: 'first' }]} />)

      const viewport = container.querySelector('.chat__messages')
      stubViewportMetrics(viewport)
      viewport.scrollTop = 0
      fireEvent.scroll(viewport)

      expect(screen.getByRole('button', { name: /jump to latest/i })).toBeInTheDocument()
    })

    it('returns to the live edge and hides the control when the reader jumps to the latest message', async () => {
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} messages={[{ role: 'user', content: 'first' }]} />)

      const viewport = container.querySelector('.chat__messages')
      stubViewportMetrics(viewport)
      viewport.scrollTop = 0
      fireEvent.scroll(viewport)
      await user.click(screen.getByRole('button', { name: /jump to latest/i }))

      await waitFor(() => expect(viewport.scrollTop).toBe(1000))
      expect(screen.queryByRole('button', { name: /jump to latest/i })).not.toBeInTheDocument()
    })

    it('keeps the control hidden in an empty conversation', () => {
      const { container } = render(<ChatPanel {...defaultProps} messages={[]} />)

      const viewport = container.querySelector('.chat__messages')
      stubViewportMetrics(viewport)
      viewport.scrollTop = 0
      fireEvent.scroll(viewport)

      expect(screen.queryByRole('button', { name: /jump to latest/i })).not.toBeInTheDocument()
    })
  })

  describe('message rail', () => {
    let resizeObservers

    beforeEach(() => {
      resizeObservers = []
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback) {
            this.callback = callback
            this.observe = vi.fn()
            this.disconnect = vi.fn()
            resizeObservers.push(this)
          }
        }
      )
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    function overflowViewport(container) {
      const viewport = container.querySelector('.chat__messages')
      Object.defineProperty(viewport, 'scrollHeight', { configurable: true, get: () => 2000 })
      Object.defineProperty(viewport, 'clientHeight', { configurable: true, get: () => 400 })

      act(() => resizeObservers.forEach(observer => observer.callback([])))
    }

    const MESSAGES = [
      { role: 'user', content: 'How do refunds work?' },
      { role: 'assistant', parts: [{ type: 'text', content: 'Within 14 days.' }] },
    ]

    it('hides the rail while the transcript fits in the viewport', () => {
      render(<ChatPanel {...defaultProps} messages={MESSAGES} />)

      expect(screen.queryByRole('navigation', { name: /conversation messages/i })).not.toBeInTheDocument()
    })

    it('shows one rail control per message once the transcript overflows', () => {
      const { container } = render(<ChatPanel {...defaultProps} messages={MESSAGES} />)

      overflowViewport(container)

      const rail = screen.getByRole('navigation', { name: /conversation messages/i })
      expect(within(rail).getByRole('button', { name: 'Question 1: How do refunds work?' })).toBeInTheDocument()
      expect(within(rail).getByRole('button', { name: 'Answer 2: Within 14 days.' })).toBeInTheDocument()
    })

    it('scrolls to the picked message when a rail control is used', async () => {
      const user = userEvent.setup()
      const { container } = render(<ChatPanel {...defaultProps} messages={MESSAGES} />)
      Element.prototype.scrollIntoView.mockClear()

      overflowViewport(container)
      const rail = screen.getByRole('navigation', { name: /conversation messages/i })
      await user.click(within(rail).getByRole('button', { name: 'Question 1: How do refunds work?' }))

      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    })
  })

  describe('bot mode', () => {
    const BOT = { id: 3, name: 'Ticket triager', description: 'Reviews the new tickets.', avatarSeed: 'seed-3' }

    it('shows the bot in the topbar instead of a conversation title', () => {
      const messages = [{ role: 'assistant', parts: [{ type: 'text', content: 'Hi! I am Ticket triager.' }] }]
      render(<ChatPanel {...defaultProps} messages={messages} bot={BOT} />)

      expect(screen.getByRole('heading', { name: 'Ticket triager' })).toBeInTheDocument()
      expect(screen.getByText('Reviews the new tickets.')).toBeInTheDocument()
      expect(screen.queryByLabelText('Share conversation')).not.toBeInTheDocument()
    })

    it('shows a loading line instead of the empty state while the conversation loads', () => {
      render(<ChatPanel {...defaultProps} bot={BOT} isFetching />)

      expect(screen.getByText('Loading the conversation…')).toBeInTheDocument()
      expect(screen.queryByText('Ask Soporti anything')).not.toBeInTheDocument()
    })

    it('shows why the conversation could not be loaded', () => {
      render(<ChatPanel {...defaultProps} bot={BOT} fetchError="Failed to load the conversation" />)

      expect(screen.getByRole('alert')).toHaveTextContent('Failed to load the conversation')
      expect(screen.queryByText('Loading the conversation…')).not.toBeInTheDocument()
    })

    it('shows nothing in place of an empty conversation once it is loaded', () => {
      const { container } = render(<ChatPanel {...defaultProps} bot={BOT} />)

      expect(container.querySelector('.chat__empty')).toBeNull()
      expect(container.querySelector('.chat__status')).toBeNull()
    })

    it('opens the routines and the bot settings from the topbar', async () => {
      const onOpenRoutines = vi.fn()
      const onEditBot = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bot={BOT} onOpenRoutines={onOpenRoutines} onEditBot={onEditBot} />)

      await user.click(screen.getByRole('button', { name: 'Routines' }))
      await user.click(screen.getByRole('button', { name: 'Edit bot' }))

      expect(onOpenRoutines).toHaveBeenCalledTimes(1)
      expect(onEditBot).toHaveBeenCalledTimes(1)
    })

    it('goes back to the bots from the topbar', async () => {
      const onBackToBots = vi.fn()
      const user = userEvent.setup()
      render(<ChatPanel {...defaultProps} bot={BOT} onBackToBots={onBackToBots} />)

      await user.click(screen.getByRole('button', { name: 'Back to bots' }))

      expect(onBackToBots).toHaveBeenCalledTimes(1)
    })
  })
})
