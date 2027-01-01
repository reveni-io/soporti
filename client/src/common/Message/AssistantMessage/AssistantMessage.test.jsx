import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AssistantMessage from './AssistantMessage.jsx'

const REAL_CLIPBOARD = navigator.clipboard

function useClipboard(clipboard) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

afterEach(() => {
  useClipboard(REAL_CLIPBOARD)
})

describe('AssistantMessage', () => {
  it('shows a typing indicator while there is nothing to render yet', () => {
    const { container } = render(<AssistantMessage message={{ parts: [] }} isStreaming />)

    expect(container.querySelector('.message__typing')).toBeInTheDocument()
  })

  it('labels the result of a routine with its title', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'routine', routineId: 9, title: 'Queue review' },
            { type: 'text', content: 'Three new tickets.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Routine · Queue review')).toBeInTheDocument()
    expect(screen.getByText('Three new tickets.')).toBeInTheDocument()
  })

  it('names the bot that started a routine next to its title', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'routine', routineId: 9, title: 'Queue review', launchedBy: 'Legal' },
            { type: 'text', content: 'Three new tickets.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Routine · Queue review · started by Legal')).toBeInTheDocument()
    expect(screen.getByText('Three new tickets.')).toBeInTheDocument()
  })

  it('labels a routine that could not run', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'routine', routineId: 9, title: 'Queue review' },
            { type: 'error', content: 'I could not run this routine.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Routine · Queue review')).toBeInTheDocument()
    expect(screen.getByText('I could not run this routine.')).toBeInTheDocument()
  })

  it('shows the request another bot sent above the answer, outside the copied text', async () => {
    const writeText = vi.fn().mockResolvedValue()
    useClipboard({ writeText })
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'bot_request', fromBotId: 3, fromName: 'Ticket triager', message: 'Check the refund of #4821.' },
            { type: 'text', content: 'The refund went out today.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Request from Ticket triager')).toBeInTheDocument()
    expect(screen.getByText('Check the refund of #4821.').tagName).toBe('BLOCKQUOTE')
    expect(screen.getByText('The refund went out today.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /show more/i })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Copy answer' }))

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('The refund went out today.')
  })

  it('says a request came from Soporti and shows why the bot could not answer it', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'bot_request', fromBotId: null, fromName: 'Soporti', message: 'Summarize the disputes.' },
            { type: 'error', content: 'Legal could not finish this request.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Request from Soporti')).toBeInTheDocument()
    expect(screen.getByText('Legal could not finish this request.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy answer' })).not.toBeInTheDocument()
  })

  it('clamps a long request and expands it on demand', async () => {
    const user = userEvent.setup()
    const request = `Review these tickets: ${'#4821 refund failed. '.repeat(20)}`
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'bot_request', fromBotId: 3, fromName: 'Ticket triager', message: request },
            { type: 'text', content: 'Done.' },
          ],
        }}
        isStreaming={false}
      />
    )

    const quote = screen.getByText(request.trim(), { normalizer: text => text.trim() })
    expect(quote).toHaveClass('message__request-text--clamped')

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(quote).not.toHaveClass('message__request-text--clamped')

    await user.click(screen.getByRole('button', { name: 'Show less' }))
    expect(quote).toHaveClass('message__request-text--clamped')
  })

  it('shows no routine label on a regular answer', () => {
    render(<AssistantMessage message={{ parts: [{ type: 'text', content: 'Hello' }] }} isStreaming={false} />)

    expect(screen.queryByText(/^Routine ·/)).not.toBeInTheDocument()
  })

  it('renders text parts as markdown', () => {
    render(<AssistantMessage message={{ parts: [{ type: 'text', content: '**bold**' }] }} isStreaming={false} />)

    expect(screen.getByText('bold')).toBeInTheDocument()
  })

  it('groups tool calls into a single steps block', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'tool_call', tool: 'search_code', input: { query: 'refund' }, done: true, durationMs: 120 },
            { type: 'tool_call', tool: 'get_file_contents', input: { repo: 'org/app', path: 'a.js' }, done: false },
          ],
        }}
        isStreaming
      />
    )

    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(screen.getByText('1/2 steps')).toBeInTheDocument()
    expect(screen.getByText('Searching code')).toBeInTheDocument()
    expect(screen.getByText('"refund"')).toBeInTheDocument()
    expect(screen.getByText('120ms')).toBeInTheDocument()
    expect(screen.getByText('org/app/a.js')).toBeInTheDocument()
  })

  it('collapses a finished step block once the answer follows it', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'tool_call', tool: 'search_code', input: {}, done: true, durationMs: 120 },
            { type: 'text', content: 'Here is the answer.' },
          ],
        }}
        isStreaming
      />
    )

    expect(screen.getByRole('button', { name: /done/i })).toHaveAttribute('aria-expanded', 'false')
  })

  it('labels the answer once with each skill of the bot it used, saved, changed or forgot, outside the steps', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'tool_call', tool: 'load_skill', input: { skill: 'disputes-summary' }, done: true },
            { type: 'bot_skill', name: 'disputes-summary', action: 'used' },
            { type: 'tool_call', tool: 'save_skill', input: {}, done: true },
            { type: 'bot_skill', name: 'disputes-summary', action: 'updated' },
            { type: 'bot_skill', name: 'refund-reply', action: 'saved' },
            { type: 'bot_skill', name: 'old-format', action: 'forgotten' },
            { type: 'text', content: 'Four disputes this week.' },
          ],
        }}
        isStreaming={false}
      />
    )

    const skills = screen.getByRole('list', { name: 'Skills' })
    expect(
      within(skills)
        .getAllByRole('listitem')
        .map(item => item.textContent)
    ).toEqual(['Changed skilldisputes-summary', 'Saved skillrefund-reply', 'Forgot skillold-format'])
    expect(within(skills).queryByRole('button')).not.toBeInTheDocument()
    expect(within(skills).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2 steps/i })).toBeInTheDocument()
  })

  it('shows the skill label while the steps are still folded and leaves it out of the copied answer', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    useClipboard({ writeText })
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'tool_call', tool: 'load_skill', input: { skill: 'disputes-summary' }, done: true },
            { type: 'bot_skill', name: 'disputes-summary', action: 'used' },
            { type: 'text', content: 'Four disputes this week.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByRole('button', { name: /done/i })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('list', { name: 'Skills' })).toHaveTextContent('Used skilldisputes-summary')

    await userEvent.click(screen.getByRole('button', { name: 'Copy answer' }))

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('Four disputes this week.')
  })

  it('shows the skills of the bot under the label of a routine report', () => {
    render(
      <AssistantMessage
        message={{
          parts: [
            { type: 'routine', routineId: 9, title: 'Queue review' },
            { type: 'bot_skill', name: 'ticket-triage', action: 'used' },
            { type: 'text', content: 'Three new tickets.' },
          ],
        }}
        isStreaming={false}
      />
    )

    expect(screen.getByText('Routine · Queue review')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Skills' })).toHaveTextContent('Used skillticket-triage')
  })

  it('shows no skill label on an answer that used none', () => {
    render(<AssistantMessage message={{ parts: [{ type: 'text', content: 'Hello' }] }} isStreaming={false} />)

    expect(screen.queryByRole('list', { name: 'Skills' })).not.toBeInTheDocument()
  })

  it('renders error parts', () => {
    const { container } = render(
      <AssistantMessage message={{ parts: [{ type: 'error', content: 'Something broke.' }] }} isStreaming={false} />
    )

    expect(container.querySelector('.message__error').textContent).toBe('Something broke.')
  })

  it('renders the cases of a Legal run', () => {
    const legalCase = {
      source: 'zendesk',
      ticketId: '48213',
      customer: 'customer-a@example.com',
      subject: 'Refund',
      customerMessage: 'Where is my refund?',
      dataFacts: [],
      draft: { subject: 'Your refund', body: 'Hello' },
      status: 'not_checked',
      reason: 'the review could not run',
      warnings: 0,
      review: null,
    }

    render(<AssistantMessage message={{ parts: [{ type: 'legal-run', cases: [legalCase] }] }} isStreaming={false} />)

    expect(screen.getByText('Where is my refund?')).toBeInTheDocument()
  })

  it('renders the review of a guard', () => {
    const part = {
      type: 'guard-check',
      guard: 'Refunds',
      status: 'not_checked',
      warnings: 0,
      review: null,
      reason: 'no model',
    }

    render(<AssistantMessage message={{ parts: [part] }} isStreaming={false} />)

    expect(screen.getByText('Not reviewed: no model.')).toBeInTheDocument()
  })

  it('ignores an unknown part type', () => {
    const { container } = render(
      <AssistantMessage message={{ parts: [{ type: 'future_thing', content: 'x' }] }} isStreaming={false} />
    )

    expect(container.querySelector('.message__bubble').textContent).toBe('')
  })

  it('copies every text part of the answer, in order, as markdown', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    useClipboard({ writeText })
    const message = {
      parts: [
        { type: 'text', content: '## Diagnosis' },
        { type: 'text', content: '- first\n- second' },
      ],
    }
    render(<AssistantMessage message={message} isStreaming={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'Copy answer' }))

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('## Diagnosis\n\n- first\n- second')
  })

  it('leaves tool calls and errors out of the copied answer', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    useClipboard({ writeText })
    const message = {
      parts: [
        { type: 'tool_call', tool: 'search_code', input: {}, done: true },
        { type: 'text', content: 'The answer.' },
        { type: 'error', content: 'Something broke.' },
      ],
    }
    render(<AssistantMessage message={message} isStreaming={false} />)

    await userEvent.click(screen.getByRole('button', { name: 'Copy answer' }))

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('The answer.')
  })

  it('offers the copy action only once the answer is complete', () => {
    const message = { parts: [{ type: 'text', content: 'done' }] }
    const { rerender } = render(<AssistantMessage message={message} isStreaming />)
    expect(screen.queryByRole('button', { name: 'Copy answer' })).not.toBeInTheDocument()

    rerender(<AssistantMessage message={message} isStreaming={false} />)

    expect(screen.getByRole('button', { name: 'Copy answer' })).toBeInTheDocument()
  })

  it('offers no copy action when the answer has no text', () => {
    const message = { parts: [{ type: 'error', content: 'Something broke.' }] }
    render(<AssistantMessage message={message} isStreaming={false} />)

    expect(screen.queryByRole('button', { name: 'Copy answer' })).not.toBeInTheDocument()
  })

  it('lists the sources cited in the answer', () => {
    const message = {
      parts: [
        { type: 'text', content: 'The refund window is 30 days, see [the policy](https://notion.so/refunds).' },
        { type: 'text', content: 'It is enforced in [refunds.js](https://github.com/org/app/blob/main/refunds.js).' },
      ],
    }
    render(<AssistantMessage message={message} isStreaming={false} />)

    expect(screen.getByRole('button', { name: /sources/i }).textContent).toContain('2')
    expect(screen.getByRole('link', { name: 'the policy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Source 2: github.com' })).toBeInTheDocument()
  })

  it('opens the sources on the row of the clicked marker', async () => {
    const message = {
      parts: [
        {
          type: 'text',
          content: 'See [the policy](https://notion.so/refunds) and [the issue](https://sentry.io/issues/1).',
        },
      ],
    }
    render(<AssistantMessage message={message} isStreaming={false} />)
    expect(screen.getByRole('button', { name: /sources/i })).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(screen.getByRole('button', { name: 'Source 2: sentry.io' }))

    expect(screen.getByRole('button', { name: /sources/i })).toHaveAttribute('aria-expanded', 'true')
    const rows = screen.getAllByRole('listitem')
    expect(rows[1]).toHaveAttribute('aria-current', 'true')
    expect(rows[0]).not.toHaveAttribute('aria-current')
  })

  it('shows no sources for an answer without links', () => {
    render(
      <AssistantMessage message={{ parts: [{ type: 'text', content: 'No sources here.' }] }} isStreaming={false} />
    )

    expect(screen.queryByRole('button', { name: /sources/i })).not.toBeInTheDocument()
  })
})
