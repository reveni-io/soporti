import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SendBack from './SendBack.jsx'
import { CONFLICT_STATUS, FLOW_AGAIN_PORT, FLOW_ASK_APPROVAL } from '../../../../constants.js'

const ANSWER_URL_RE = /\/api\/flow-asks\/5\/answer$/

const NOTE = 'Shorter.'

const ANSWERED = 'This question already has an answer.'

const ASK_TITLE = 'Send this reply?'
const SEND_BACK = 'Or send it back with a note'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('SendBack', () => {
  it('sends the draft back to its agent with the note written', async () => {
    const ask = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: ASK_TITLE,
      text: 'Hi',
      isEditable: true,
      canDraftAgain: true,
    }
    const answered = { ...ask, answer: { port: FLOW_AGAIN_PORT, note: NOTE } }

    global.fetch = vi.fn().mockResolvedValue(respond({ ask: answered }))

    const onAnswered = vi.fn()

    render(<SendBack ask={ask} token="tok" onLogout={vi.fn()} onAnswered={onAnswered} />)

    const again = screen.getByRole('button', { name: 'Draft it again' })

    expect(again).toBeDisabled()

    await userEvent.type(screen.getByRole('textbox', { name: SEND_BACK }), NOTE)
    await userEvent.click(again)

    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith(answered)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: FLOW_AGAIN_PORT, note: NOTE })
  })

  it('says why the draft could not go back, and asks for the question again once it has an answer', async () => {
    const ask = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: ASK_TITLE,
      text: 'Hi',
      isEditable: true,
      canDraftAgain: true,
    }

    global.fetch = vi.fn().mockResolvedValue(respond({ error: ANSWERED }, CONFLICT_STATUS))

    const onStale = vi.fn()

    render(<SendBack ask={ask} token="tok" onLogout={vi.fn()} onAnswered={vi.fn()} onStale={onStale} />)

    await userEvent.type(screen.getByRole('textbox', { name: SEND_BACK }), `${NOTE}{Enter}`)

    expect(await screen.findByText(ANSWERED)).toBeInTheDocument()
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()
  })
})
