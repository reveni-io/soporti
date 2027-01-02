import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlowAsk from './FlowAsk.jsx'
import { formatWhen } from '../block-catalog.js'
import { ROUTES } from '../../../router/constants.js'
import { FLOW_AGAIN_PORT, FLOW_ASK_APPROVAL, FLOW_ASK_QUESTION, FLOW_YES_PORT } from '../../../constants.js'

const SPACES_RE = /\s+/g
const ASK_URL_RE = /\/api\/flow-asks\/5$/
const ANSWER_URL_RE = /\/api\/flow-asks\/5\/answer$/
const ANSWER_BUTTON_RE = /answer/i

const CREATED = '2026-12-18T17:20:00.000Z'
const EXPIRES = '2026-12-19T17:20:00.000Z'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(ask, answerResponse) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    if (options.method === 'POST') return Promise.resolve(answerResponse(JSON.parse(options.body)))

    return Promise.resolve(respond({ ask }))
  })
}

function postedBodies() {
  const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

  return posts.map(([, options]) => JSON.parse(options.body))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowAsk', () => {
  it('says yes to what goes on, with the changes made to it', async () => {
    const ask = {
      id: 5,
      runId: 11,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will confirm the deletion within 30 days.',
      isEditable: true,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: EXPIRES,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
    }

    mockApi(ask, body => respond({ ask: { ...ask, answer: { port: body.answer, text: body.text } } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const text = await screen.findByRole('textbox', { name: 'What goes on. You can change it.' })
    const deadline = `With no answer by ${formatWhen(EXPIRES)}, it counts as a No.`.replace(SPACES_RE, ' ')

    expect(screen.getByText(deadline)).toBeInTheDocument()

    await userEvent.clear(text)
    await userEvent.type(text, 'Done within 30 days.')
    await userEvent.click(screen.getByRole('button', { name: 'Yes, go on' }))

    expect(screen.getByRole('heading', { name: 'Send this reply?' })).toBeInTheDocument()
    expect(postedBodies()).toEqual([{ answer: FLOW_YES_PORT, text: 'Done within 30 days.' }])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(ASK_URL_RE)
    expect(global.fetch.mock.calls.at(-1)[0]).toMatch(ANSWER_URL_RE)
    expect(global.fetch.mock.calls.at(-1)[1].headers.Authorization).toBe('Bearer tok')
    expect(await screen.findByRole('status')).toHaveTextContent('You said yes. The flow goes on through Yes.')
    expect(screen.getByRole('status')).toHaveTextContent('Done within 30 days.')
  })

  it('answers a question once something is written', async () => {
    const ask = {
      id: 6,
      runId: 11,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask the team',
      text: 'Do we refund without the box?',
      isEditable: false,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: null,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
    }

    mockApi(ask, body => respond({ ask: { ...ask, answer: body } }))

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
    expect(screen.getByRole('link', { name: 'Legal reply, checked' })).toHaveAttribute('href', ROUTES.FLOWS)
    expect(postedBodies()).toEqual([{ text: 'Yes, if unused.' }])
    expect(await screen.findByRole('status')).toHaveTextContent('The flow goes on with your answer.')
  })

  it('shows the answer given elsewhere when the question was already answered', async () => {
    const ask = {
      id: 5,
      runId: 11,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask the team',
      text: 'Which plan?',
      isEditable: false,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: null,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
    }
    let stored = ask

    global.fetch = vi.fn().mockImplementation((url, options = {}) => {
      if (options.method !== 'POST') return Promise.resolve(respond({ ask: stored }))

      stored = { ...ask, answer: { text: 'Pro plan' } }

      return Promise.resolve(respond({ error: 'This question already has an answer.' }, 409))
    })

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(await screen.findByRole('textbox', { name: 'Your answer' }), 'Basic')
    await userEvent.click(screen.getByRole('button', { name: 'Answer and go on' }))

    const loads = global.fetch.mock.calls.filter(([url, options]) => options.method === 'GET' && ASK_URL_RE.test(url))

    expect(await screen.findByRole('status')).toHaveTextContent('Pro plan')
    expect(screen.queryByRole('button', { name: 'Answer and go on' })).toBeNull()
    expect(postedBodies()).toEqual([{ text: 'Basic' }])
    expect(loads).toHaveLength(2)
  })

  it('sends a draft back with a note, and shows what the customer wrote and the run', async () => {
    const ask = {
      id: 5,
      runId: 11,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will confirm the deletion within 30 days.',
      isEditable: true,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: EXPIRES,
      flowId: 3,
      wrote: { who: 'Marta', text: 'Delete my data.' },
      next: [],
      canDraftAgain: true,
    }

    mockApi(ask, body => respond({ ask: { ...ask, answer: { port: body.answer, note: body.note } } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const wrote = await screen.findByRole('region', { name: 'What started it' })

    expect(wrote).toHaveTextContent('Marta wrote')
    expect(wrote).toHaveTextContent('Delete my data.')
    expect(screen.getByRole('link', { name: 'See every step of this run' })).toHaveAttribute(
      'href',
      '/flows/3/runs?run=11'
    )
    expect(screen.queryByRole('region', { name: 'When you answer' })).toBeNull()

    await userEvent.type(screen.getByRole('textbox', { name: 'Or send it back with a note' }), 'Shorter.')
    await userEvent.click(screen.getByRole('button', { name: 'Draft it again' }))

    expect(postedBodies()).toEqual([{ answer: FLOW_AGAIN_PORT, note: 'Shorter.' }])
    expect(await screen.findByRole('status')).toHaveTextContent('Back with the agent.')
    expect(screen.getByRole('status')).toHaveTextContent('Shorter.')
    expect(screen.queryByRole('form', { name: 'Ask for another draft' })).toBeNull()
  })

  it('stops the run from a question and says what comes after an answer', async () => {
    const ask = {
      id: 6,
      runId: 11,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask the team',
      text: 'Do we refund without the box?',
      isEditable: false,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: null,
      flowId: null,
      wrote: { who: '', text: 'Where is my parcel?' },
      next: ['Leave the reply', 'Tell the team'],
      canDraftAgain: false,
    }

    mockApi(ask, body => respond({ ask: { ...ask, answer: { stop: body.stop } } }))

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('region', { name: 'When you answer' })).toHaveTextContent(
      'It goes on to “Leave the reply” and “Tell the team” with what you write.'
    )
    expect(screen.getByRole('region', { name: 'What started it' })).toHaveTextContent('They wrote')
    expect(
      screen.getByText('Write it as you would tell a colleague. The next blocks use it as it is.')
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Stop here' }))

    expect(postedBodies()).toEqual([{ stop: true, text: '' }])
    expect(await screen.findByRole('status')).toHaveTextContent('You stopped the run here.')
  })

  it('says when nobody answered in time', async () => {
    const ask = {
      id: 6,
      runId: 11,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask the team',
      text: 'Do we refund without the box?',
      isEditable: false,
      answer: { late: true },
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: null,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
    }

    mockApi(ask)

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('status')).toHaveTextContent('Nobody answered in time.')
    expect(screen.getByRole('link', { name: 'Back to your flows' })).toHaveAttribute('href', ROUTES.FLOWS)
    expect(screen.getByRole('region', { name: 'When you answer' })).toHaveTextContent(
      'Nothing comes after, so the flow ends here.'
    )
    expect(screen.queryByRole('region', { name: 'What started it' })).toBeNull()
  })

  it('says when the run ended before anyone answered', async () => {
    const ask = {
      id: 6,
      runId: 11,
      kind: FLOW_ASK_QUESTION,
      title: 'Ask the team',
      text: 'Do we refund without the box?',
      isEditable: false,
      answer: { closed: true },
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: null,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
    }

    mockApi(ask)

    render(
      <MemoryRouter>
        <FlowAsk askId={6} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('status')).toHaveTextContent('The run ended before anyone answered.')
    expect(screen.queryByRole('button', { name: ANSWER_BUTTON_RE })).toBeNull()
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

  it('says what the guard decided, on which try and what it warned about', async () => {
    const passed = { name: 'Legal', passed: true, tries: 2, warnings: 'Gives the legal basis?: no' }
    const ask = {
      id: 5,
      runId: 11,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'We will confirm the deletion within 30 days.',
      isEditable: true,
      answer: null,
      flowName: 'Legal reply, checked',
      createdAt: CREATED,
      expiresAt: EXPIRES,
      flowId: null,
      wrote: null,
      next: [],
      canDraftAgain: false,
      guard: passed,
    }

    mockApi(ask, () => respond({}))

    const { unmount } = render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const panel = await screen.findByRole('region', { name: 'The guard' })

    expect(panel).toHaveTextContent('The Legal guard passes it')
    expect(panel).toHaveTextContent('On try 2. Before, it warned: Gives the legal basis?: no')

    unmount()

    mockApi({ ...ask, guard: { ...passed, tries: 1, warnings: '' } }, () => respond({}))

    const { unmount: unmountFirst } = render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('region', { name: 'The guard' })).toHaveTextContent('On the first try.')

    unmountFirst()

    mockApi({ ...ask, guard: { ...passed, passed: false } }, () => respond({}))

    render(
      <MemoryRouter>
        <FlowAsk askId={5} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const warned = await screen.findByRole('region', { name: 'The guard' })

    expect(warned).toHaveTextContent('The Legal guard warns')
    expect(warned).toHaveTextContent('It warns: Gives the legal basis?: no')
  })
})
