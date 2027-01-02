import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import WaitingAsk from './WaitingAsk.jsx'
import { approvalAskFixture } from '../__fixtures__/asks.js'
import { CONFLICT_STATUS, FLOW_ASK_QUESTION, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../../../constants.js'

const ANSWER_URL_RE = /\/api\/flow-asks\/5\/answer$/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('WaitingAsk', () => {
  it('answers a yes right from the list and sends what the flow wrote', async () => {
    const approval = approvalAskFixture

    global.fetch = vi.fn().mockResolvedValue(respond({ ask: { ...approval, answer: { port: FLOW_YES_PORT } } }))

    render(
      <MemoryRouter>
        <ul>
          <WaitingAsk ask={approval} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByRole('listitem')).toHaveTextContent(/^Send this reply\?Legal, /)

    await userEvent.click(screen.getByRole('button', { name: 'Yes' }))

    expect(await screen.findByRole('status')).toHaveTextContent('You said yes. The flow goes on through Yes.')
    expect(screen.queryByRole('button', { name: 'No' })).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].method).toBe('POST')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
      answer: FLOW_YES_PORT,
      text: 'We will delete your data.',
    })
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('sends only the no when the text cannot change, says when it fails and asks for the list again', async () => {
    const approval = approvalAskFixture

    global.fetch = vi
      .fn()
      .mockResolvedValue(respond({ error: 'This question already has an answer.' }, CONFLICT_STATUS))

    const onStale = vi.fn()

    render(
      <MemoryRouter>
        <ul>
          <WaitingAsk ask={{ ...approval, isEditable: false }} token="tok" onLogout={vi.fn()} onStale={onStale} />
        </ul>
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(await screen.findByText('This question already has an answer.')).toBeInTheDocument()
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: FLOW_NO_PORT })
    expect(screen.getByRole('button', { name: 'Yes' })).toBeEnabled()
  })

  it('links a question to its page instead of answering it here', () => {
    const approval = approvalAskFixture
    const question = { ...approval, id: 6, kind: FLOW_ASK_QUESTION, text: 'Do we refund?' }

    render(
      <MemoryRouter>
        <ul>
          <WaitingAsk ask={question} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Do we refund?' })).toHaveAttribute('href', '/flows/asks/6')
    expect(screen.getByRole('link', { name: 'Answer' })).toHaveAttribute('href', '/flows/asks/6')
    expect(screen.queryByRole('button', { name: 'Yes' })).toBeNull()
  })
})
