import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlowAsk from './FlowAsk.jsx'
import { formatWhen } from '../block-catalog.js'

const CREATED = '2026-12-18T17:20:00.000Z'
const EXPIRES = '2026-12-19T17:20:00.000Z'
const APPROVAL = {
  id: 5,
  kind: 'approval',
  title: 'Send this reply?',
  text: 'We will confirm the deletion within 30 days.',
  isEditable: true,
  answer: null,
  flowName: 'Legal reply, checked',
  createdAt: CREATED,
  expiresAt: EXPIRES,
}
const QUESTION = {
  ...APPROVAL,
  id: 6,
  kind: 'question',
  title: 'Ask the team',
  text: 'Do we refund without the box?',
  isEditable: false,
  expiresAt: null,
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(ask, answerResponse) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    if (options.method === 'POST') return Promise.resolve(answerResponse(JSON.parse(options.body)))
    return Promise.resolve(respond({ ask }))
  })
}

function postedBody() {
  const post = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST')

  return JSON.parse(post[1].body)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowAsk', () => {
  it('says yes to what goes on, with the changes made to it', async () => {
    mockApi(APPROVAL, body => respond({ ask: { ...APPROVAL, answer: { port: body.answer, text: body.text } } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const text = await screen.findByRole('textbox', { name: 'What goes on. You can change it.' })
    const deadline = `With no answer by ${formatWhen(EXPIRES)}, it counts as a No.`.replace(/\s+/g, ' ')
    expect(screen.getByText(deadline)).toBeInTheDocument()
    await userEvent.clear(text)
    await userEvent.type(text, 'Done within 30 days.')
    await userEvent.click(screen.getByRole('button', { name: 'Yes, go on' }))

    expect(screen.getByRole('heading', { name: 'Send this reply?' })).toBeInTheDocument()
    expect(postedBody()).toEqual({ answer: 'yes', text: 'Done within 30 days.' })
    expect(global.fetch.mock.calls.at(-1)[0]).toMatch(/\/api\/flow-asks\/5\/answer$/)
    expect(await screen.findByRole('status')).toHaveTextContent('You said yes. The flow goes on through Yes.')
    expect(screen.getByRole('status')).toHaveTextContent('Done within 30 days.')
  })

  it('says no to what it can only read', async () => {
    const ask = { ...APPROVAL, isEditable: false }
    mockApi(ask, body => respond({ ask: { ...ask, answer: { port: body.answer } } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByRole('button', { name: 'No' }))

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(postedBody()).toEqual({ answer: 'no' })
    expect(await screen.findByRole('status')).toHaveTextContent('You said no. The flow goes on through No.')
  })

  it('answers a question once something is written', async () => {
    mockApi(QUESTION, body => respond({ ask: { ...QUESTION, answer: body } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const answer = await screen.findByRole('button', { name: 'Answer and go on' })
    expect(answer).toBeDisabled()
    await userEvent.type(screen.getByRole('textbox', { name: 'Your answer' }), 'Yes, if unused.')
    await userEvent.click(answer)

    expect(screen.getByRole('heading', { name: 'Do we refund without the box?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Legal reply, checked' })).toHaveAttribute('href', '/flows')
    expect(postedBody()).toEqual({ text: 'Yes, if unused.' })
    expect(await screen.findByRole('status')).toHaveTextContent('The flow goes on with your answer.')
  })

  it('says when nobody answered in time', async () => {
    mockApi({ ...QUESTION, answer: { late: true } })

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('status')).toHaveTextContent('Nobody answered in time.')
    expect(screen.getByRole('link', { name: 'Back to your flows' })).toHaveAttribute('href', '/flows')
  })

  it('says why the answer was not taken, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    mockApi(QUESTION, () => respond({ error: 'This question already has an answer.' }, 409))

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )
    await userEvent.type(await screen.findByRole('textbox', { name: 'Your answer' }), 'Yes')
    await userEvent.click(screen.getByRole('button', { name: 'Answer and go on' }))
    expect(await screen.findByText('This question already has an answer.')).toBeInTheDocument()

    mockApi(QUESTION, () => respond({}, 401))
    await userEvent.click(screen.getByRole('button', { name: 'Answer and go on' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('says when the question cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Question not found.' }, 404))

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(await screen.findByText('Question not found.')).toBeInTheDocument()
  })
})
