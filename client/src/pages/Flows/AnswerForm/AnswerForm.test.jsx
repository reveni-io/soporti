import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AnswerForm from './AnswerForm.jsx'
import { CONFLICT_STATUS, FLOW_ASK_APPROVAL, FLOW_ASK_QUESTION, FLOW_NO_PORT } from '../../../constants.js'

const UNAUTHORIZED_STATUS = 401
const APPROVAL_ANSWER_URL_RE = /\/api\/flow-asks\/5\/answer$/
const QUESTION_ANSWER_URL_RE = /\/api\/flow-asks\/6\/answer$/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AnswerForm', () => {
  it('says no to what it can only read', async () => {
    const approval = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will confirm the deletion within 30 days.',
      isEditable: false,
      expiresAt: null,
    }
    const onAnswered = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ ask: { ...approval, answer: { port: FLOW_NO_PORT } } }))

    render(<AnswerForm ask={approval} token="tok" onLogout={vi.fn()} onAnswered={onAnswered} />)

    await userEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('We will confirm the deletion within 30 days.')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(APPROVAL_ANSWER_URL_RE)
    expect(global.fetch.mock.calls[0][1].method).toBe('POST')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: FLOW_NO_PORT })
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith({ ...approval, answer: { port: FLOW_NO_PORT } })
  })

  it('says why the answer was not taken, asks for the question again, and logs out when the session is gone', async () => {
    const approval = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will confirm the deletion within 30 days.',
      isEditable: false,
      expiresAt: null,
    }
    const question = {
      ...approval,
      id: 6,
      kind: FLOW_ASK_QUESTION,
      text: 'Do we refund without the box?',
      isEditable: true,
    }
    const onLogout = vi.fn()
    const onStale = vi.fn()

    global.fetch = vi
      .fn()
      .mockResolvedValue(respond({ error: 'This question already has an answer.' }, CONFLICT_STATUS))

    render(<AnswerForm ask={question} token="tok" onLogout={onLogout} onAnswered={vi.fn()} onStale={onStale} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Your answer' }), 'Yes')
    await userEvent.click(screen.getByRole('button', { name: 'Answer and go on' }))

    expect(await screen.findByText('This question already has an answer.')).toBeInTheDocument()
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(QUESTION_ANSWER_URL_RE)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ text: 'Yes' })

    global.fetch = vi.fn().mockResolvedValue(respond({}, UNAUTHORIZED_STATUS))

    await userEvent.click(screen.getByRole('button', { name: 'Answer and go on' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(QUESTION_ANSWER_URL_RE)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ text: 'Yes' })
  })
})
