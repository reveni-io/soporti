import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import FlowList from './FlowList.jsx'
import { FLOW_TEMPLATES } from './flow-templates.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_ASK_APPROVAL,
  FLOW_ASK_QUESTION,
  FLOW_CONDITION_BLOCK,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_RUN_FAILED,
  FLOW_RUN_WAITING,
  FLOW_SHARED_TEMPLATE_USES,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_WAITING_FOR_YOU,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../constants.js'

const GET_FLOWS_ROUTE = 'GET /api/flows'
const POST_FLOWS_ROUTE = 'POST /api/flows'
const GET_ASKS_ROUTE = 'GET /api/flow-asks'
const GET_TEMPLATES_ROUTE = 'GET /api/flows/templates'

const TRIAGE_TEMPLATE_RE = /Triage and tell the team/
const LEGAL_REPLIES_RE = /Legal replies/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    const all = { [GET_ASKS_ROUTE]: respond({ asks: [] }), ...routes }
    const response = all[`${options.method ?? 'GET'} ${path}`]

    return Promise.resolve(typeof response === 'function' ? response() : (response ?? respond({}, 404)))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowList', () => {
  it('lists the flows with what starts them and whether they are on', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [flow, { ...flow, id: 4, name: 'Release notes', enabled: false }] }),
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Flows' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Urgent tickets to Slack' })).toHaveAttribute('href', '/flows/3')
    expect(screen.getAllByText('Zendesk, Support inbox')).toHaveLength(2)
    expect(screen.getByText('On')).toHaveClass('badge--success')
    expect(screen.getByText('Off')).not.toHaveClass('badge--success')
    expect(screen.queryByRole('region', { name: FLOW_WAITING_FOR_YOU })).toBeNull()
  })

  it('says when each flow last ran and where to see it', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }
    const startedAt = '2026-12-21T09:00:00.000Z'
    const graph = {
      blocks: [...flow.graph.blocks, { id: 'c', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Slack message' }],
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({
        flows: [
          {
            ...flow,
            graph,
            lastRun: { id: 11, status: FLOW_RUN_FAILED, blockTitle: 'Slack message', startedAt, askId: null },
          },
          {
            ...flow,
            id: 4,
            name: 'Legal',
            lastRun: { id: 12, status: FLOW_RUN_WAITING, startedAt, askId: 8, askKind: FLOW_ASK_APPROVAL },
          },
          { ...flow, id: 5, name: 'Release notes', lastRun: null },
        ],
      }),
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'Failed at “Slack message”' })).toHaveAttribute(
      'href',
      '/flows/3/runs'
    )
    expect(screen.getByRole('link', { name: 'Waiting for your yes' })).toHaveAttribute('href', '/flows/asks/8')
    expect(screen.getByText('Not run yet')).toBeInTheDocument()
    expect(screen.getAllByText('On')).toHaveLength(3)
  })

  it('keeps saying whether a flow is on or off when its last run failed', async () => {
    const lastRun = {
      id: 11,
      status: FLOW_RUN_FAILED,
      blockTitle: 'Slack message',
      startedAt: '2026-12-21T09:00:00.000Z',
      askId: null,
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({
        flows: [
          { id: 3, name: 'Urgent tickets', enabled: true, graph: { blocks: [] }, lastRun },
          { id: 4, name: 'Legal', enabled: false, graph: { blocks: [] }, lastRun: { ...lastRun, id: 12 } },
        ],
      }),
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const urgent = await screen.findByRole('row', { name: /Urgent tickets/ })
    const legal = screen.getByRole('row', { name: /Legal/ })

    expect(within(urgent).getByText('On')).toBeInTheDocument()
    expect(within(legal).getByText('Off')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Failed at “Slack message”' })).toHaveLength(2)
  })

  it('links to what the flows are waiting for, and says when it cannot be loaded', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }
    const createdAt = '2026-12-18T17:20:00.000Z'

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [flow] }),
      [GET_ASKS_ROUTE]: respond({
        asks: [
          { id: 5, kind: FLOW_ASK_APPROVAL, title: 'Send this reply?', text: 'Hi', flowName: 'Legal', createdAt },
          {
            id: 6,
            kind: FLOW_ASK_QUESTION,
            title: 'Ask the team',
            text: 'Do we refund?',
            flowName: 'Refunds',
            createdAt,
          },
        ],
      }),
    })

    const { unmount } = render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'Send this reply?' })).toHaveAttribute('href', '/flows/asks/5')
    expect(screen.getByRole('link', { name: 'Do we refund?' })).toHaveAttribute('href', '/flows/asks/6')
    expect(screen.getByRole('region', { name: FLOW_WAITING_FOR_YOU })).toHaveTextContent('Refunds, ')

    unmount()

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [GET_ASKS_ROUTE]: respond({ error: 'Failed asks.' }, 500),
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed asks.')).toBeInTheDocument()
  })

  it('takes a yes answered elsewhere off the list once the server says it already has an answer', async () => {
    const createdAt = '2026-12-18T17:20:00.000Z'
    const approval = {
      id: 5,
      kind: FLOW_ASK_APPROVAL,
      title: 'Send this reply?',
      text: 'Hi',
      flowName: 'Legal',
      createdAt,
    }
    let asks = [approval]

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [GET_ASKS_ROUTE]: () => respond({ asks }),
      'POST /api/flow-asks/5/answer': () => {
        asks = []

        return respond({ error: 'This question already has an answer.' }, 409)
      },
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Yes' }))

    await waitFor(() => expect(screen.queryByRole('region', { name: FLOW_WAITING_FOR_YOU })).toBeNull())

    const loads = global.fetch.mock.calls.filter(([url, options]) => {
      return options.method === 'GET' && new URL(url, 'http://localhost').pathname === '/api/flow-asks'
    })
    const posts = global.fetch.mock.calls.filter(([, options]) => options.method === 'POST')

    expect(loads).toHaveLength(2)
    expect(posts).toHaveLength(1)
    expect(JSON.parse(posts[0][1].body)).toEqual({ answer: FLOW_YES_PORT, text: 'Hi' })
  })

  it('says when there are no flows yet, and when they cannot be loaded', async () => {
    mockApi({ [GET_FLOWS_ROUTE]: respond({ flows: [] }) })

    const { unmount } = render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('No flows yet. Start one with “New flow”.')).toBeInTheDocument()

    unmount()

    mockApi({ [GET_FLOWS_ROUTE]: respond({ error: 'Failed to load your flows.' }, 500) })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load your flows.')).toBeInTheDocument()
  })

  it('waits for the flows, what they wait for and the templates in one place shaped like the table', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }
    let answerTemplates = null

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [flow] }),
      [GET_TEMPLATES_ROUTE]: () => {
        return new Promise(resolve => {
          answerTemplates = resolve
        })
      },
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await waitFor(() => expect(answerTemplates).not.toBeNull())

    expect(screen.getByRole('table', { name: 'Loading your flows' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('region', { name: 'Start from one that works' })).toBeNull()
    expect(screen.queryByText('No flows yet. Start one with “New flow”.')).toBeNull()

    answerTemplates(respond({ templates: [] }))

    expect(await screen.findByRole('link', { name: 'Urgent tickets to Slack' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Start from one that works' })).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Loading your flows' })).toBeNull()
  })

  it('creates a flow and opens it', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [POST_FLOWS_ROUTE]: respond({ flow: { ...flow, id: 9 } }, 201),
    })

    render(
      <MemoryRouter initialEntries={[ROUTES.FLOWS]}>
        <Routes>
          <Route path={ROUTES.FLOWS} element={<FlowList token="tok" onLogout={vi.fn()} />} />
          <Route path={ROUTES.FLOW} element={<p>Editor open</p>} />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))

    expect(await screen.findByText('Editor open')).toBeInTheDocument()

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)
    expect(JSON.parse(posts[0][1].body)).toEqual({ name: 'New flow', graph: { blocks: [], lines: [] } })
  })

  it('creates one flow when New flow is clicked twice, and keeps the buttons off until it opens', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }
    let answerPost = null

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [POST_FLOWS_ROUTE]: () => {
        return new Promise(resolve => {
          answerPost = resolve
        })
      },
    })

    render(
      <MemoryRouter initialEntries={[ROUTES.FLOWS]}>
        <Routes>
          <Route path={ROUTES.FLOWS} element={<FlowList token="tok" onLogout={vi.fn()} />} />
          <Route path={ROUTES.FLOW} element={<p>Editor open</p>} />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.dblClick(screen.getByRole('button', { name: 'New flow' }))

    expect(screen.getByRole('button', { name: 'New flow' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeDisabled()

    answerPost(respond({ flow: { ...flow, id: 9 } }, 201))

    expect(await screen.findByText('Editor open')).toBeInTheDocument()

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)
    expect(JSON.parse(posts[0][1].body)).toEqual({ name: 'New flow', graph: { blocks: [], lines: [] } })
  })

  it('creates a flow from a template, drawn and ready to fill in', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [POST_FLOWS_ROUTE]: respond({ flow: { ...flow, id: 9 } }, 201),
    })

    render(
      <MemoryRouter initialEntries={[ROUTES.FLOWS]}>
        <Routes>
          <Route path={ROUTES.FLOWS} element={<FlowList token="tok" onLogout={vi.fn()} />} />
          <Route path={ROUTES.FLOW} element={<p>Editor open</p>} />
        </Routes>
      </MemoryRouter>
    )

    const templates = within(await screen.findByRole('region', { name: 'Start from one that works' }))

    expect(templates.getAllByRole('button')).toHaveLength(FLOW_TEMPLATES.length)

    await userEvent.click(templates.getByRole('button', { name: TRIAGE_TEMPLATE_RE }))

    expect(await screen.findByText('Editor open')).toBeInTheDocument()

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)

    const created = JSON.parse(posts[0][1].body)

    expect(created.name).toBe('Triage and tell the team')
    expect(created.graph.blocks.map(block => block.type)).toEqual([
      FLOW_ZENDESK_TICKETS_BLOCK,
      FLOW_AGENT_BLOCK,
      FLOW_CONDITION_BLOCK,
      FLOW_SLACK_MESSAGE_BLOCK,
      FLOW_ZENDESK_NOTE_BLOCK,
    ])
    expect(created.graph.lines).toContainEqual({ from: 'b3', port: FLOW_YES_PORT, to: 'b4', max: null })
  })

  it('says next to the templates why one could not be started, where the person clicked', async () => {
    const refusal = 'You can have up to 20 flows. Delete one you no longer use to make another.'

    mockApi({ [GET_FLOWS_ROUTE]: respond({ flows: [] }), [POST_FLOWS_ROUTE]: respond({ error: refusal }, 422) })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const templates = within(await screen.findByRole('region', { name: 'Start from one that works' }))

    await userEvent.click(templates.getByRole('button', { name: TRIAGE_TEMPLATE_RE }))

    expect(await templates.findByText(refusal)).toBeInTheDocument()
    expect(screen.getAllByText(refusal)).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))

    await waitFor(() => expect(templates.queryByText(refusal)).not.toBeInTheDocument())
    expect(screen.getByText(refusal)).toBeInTheDocument()
  })

  it('starts from a flow an admin shared in Soporti, before the ones that come with it', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      enabled: true,
      graph: {
        blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: { view: { id: '1', title: 'Support inbox' } } }],
      },
    }
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }

    mockApi({
      [GET_FLOWS_ROUTE]: respond({ flows: [] }),
      [GET_TEMPLATES_ROUTE]: respond({
        templates: [{ id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }],
      }),
      [POST_FLOWS_ROUTE]: respond({ flow: { ...flow, id: 9 } }, 201),
    })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const templates = within(await screen.findByRole('region', { name: 'Start from one that works' }))
    const shared = templates.getByRole('button', { name: LEGAL_REPLIES_RE })

    expect(templates.getAllByRole('button')[0]).toBe(shared)
    expect(shared).toHaveTextContent(`Answers legal emails.${FLOW_SHARED_TEMPLATE_USES}`)

    await userEvent.click(shared)

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)

    const created = JSON.parse(posts[0][1].body)

    expect(created).toEqual({ name: 'Legal replies', graph })
  })

  it('says why a flow could not be created, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()

    mockApi({ [GET_FLOWS_ROUTE]: respond({ flows: [] }), [POST_FLOWS_ROUTE]: respond({ error: 'Failed.' }, 500) })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))

    expect(await screen.findByText('Failed.')).toBeInTheDocument()

    mockApi({ [POST_FLOWS_ROUTE]: respond({ error: 'Unauthorized' }, 401) })

    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })
})
