import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_INTEGRATION_PREFIX,
  FLOW_OUT_PORT,
  FLOW_RUNS_POLL_MS,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_LABELS,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_YES_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import { flowRunPath, flowRunsPath } from '../block-catalog.js'
import FlowRuns from './FlowRuns.jsx'

vi.mock('@xyflow/react', async () => {
  const { useState } = await import('react')

  return {
    ReactFlow: function ReactFlow({ nodes, nodeTypes, onNodeClick, fitView }) {
      const [fitted] = useState(() => (fitView ? nodes.map(node => node.id).join(', ') : 'nothing'))

      return (
        <div>
          <p>Fits {fitted}</p>
          {nodes.map(node => {
            const NodeComponent = nodeTypes[node.type]

            return (
              <div key={node.id}>
                <NodeComponent data={node.data} />
                <button type="button" onClick={event => onNodeClick(event, node)}>
                  Open {node.id}
                </button>
              </div>
            )
          })}
        </div>
      )
    },
    Background: function Background() {
      return null
    },
    Controls: function Controls() {
      return null
    },
    Handle: function Handle() {
      return null
    },
    Position: { Left: 'left', Right: 'right' },
    useUpdateNodeInternals: function useUpdateNodeInternals() {
      return vi.fn()
    },
  }
})

const RUNS_URL_RE = /\/api\/flows\/3\/runs$/
const STOP_URL_RE = /\/api\/flows\/3\/runs\/6\/stop$/
const TRIAGE_RE = /Triage/
const CHARGED_TWICE_RE = /Charged twice/
const ORDER_BROKEN_RE = /My order arrived broken/
const IS_IT_URGENT_RE = /Is it urgent\?/
const SAVED_IN_ANOTHER_TAB_RE = /Tickets saved in another tab/
const TELL_THE_TEAM_RE = /Tell the team/
const TICKETS_AS_THEY_WERE_RE = /Tickets as they were/
const FIND_THE_BUG_RE = /Find the bug/

const GO_ON = 'Go on from this block'
const LOADING = 'Loading...'
const BLOCK_DETAILS = 'What the block got and gave'
const STEPS = 'Steps'
const RUNS = 'Runs'
const FITS_ALL = 'Fits a, b, c'
const DIAGRAM_REGION = 'Flow'
const NO_RUNS = 'No runs yet. Run it now, or turn it on and it runs on its own.'

const GET_FLOW = 'GET /api/flows/3'
const GET_RUNS = 'GET /api/flows/3/runs'
const GET_INTEGRATIONS = 'GET /api/integrations'
const POST_RUN = 'POST /api/flows/3/runs'
const POST_GO_ON = 'POST /api/flows/3/runs/7/go-on'
const POST_STOP = 'POST /api/flows/3/runs/6/stop'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    const response = routes[`${options.method ?? 'GET'} ${path}`]

    return Promise.resolve(typeof response === 'function' ? response() : (response ?? respond({}, 404)))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('FlowRuns', () => {
  it('shows the last run first, with why it failed', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [broken, done] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Urgent tickets to Slack' })).toBeInTheDocument()

    const list = screen.getByRole('navigation', { name: RUNS })

    expect(within(list).getByRole('button', { name: CHARGED_TWICE_RE })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('region', { name: STEPS })).toHaveTextContent('Failed: Slack said not_in_channel.')
    expect(screen.getByRole('complementary', { name: BLOCK_DETAILS })).toHaveTextContent('subject: Charged twice')
  })

  it('opens another run and shows what each of its blocks gave', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [broken, done] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const list = await screen.findByRole('navigation', { name: RUNS })

    await userEvent.click(within(list).getByRole('button', { name: ORDER_BROKEN_RE }))
    await userEvent.click(screen.getByRole('button', { name: TRIAGE_RE }))

    const steps = screen.getByRole('region', { name: STEPS })

    expect(within(steps).getByRole('button', { name: IS_IT_URGENT_RE })).toHaveTextContent('Went to Yes')
    expect(screen.getByRole('complementary', { name: BLOCK_DETAILS })).toHaveTextContent(
      'urgency: high summary: Two items missing.'
    )
  })

  it('goes on from the block that failed, after showing what each block got, read and took', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const failed = {
      ...broken,
      id: 7,
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' }, took: 20 },
        { blockId: 'b', error: 'The model timed out.', got: 'Triage Charged twice', took: 61_000 },
      ],
    }
    const graph = {
      blocks: [
        flow.graph.blocks[0],
        { ...flow.graph.blocks[1], values: { sources: [`${FLOW_INTEGRATION_PREFIX}notion`] } },
        flow.graph.blocks[2],
      ],
      lines: [],
    }
    const started = { ...done, id: 10, status: FLOW_RUN_RUNNING, steps: failed.steps.slice(0, 1) }
    let runs = [failed]

    mockApi({
      [GET_FLOW]: respond({ flow: { ...flow, graph } }),
      [GET_RUNS]: () => respond({ graph, runs }),
      [GET_INTEGRATIONS]: respond({ integrations: [{ id: 'notion', name: 'Notion' }] }),
      [POST_GO_ON]: () => {
        runs = [started, failed]

        return respond({ run: started }, 202)
      },
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })

    expect(screen.getByText('Off, it runs only when you run it')).toBeInTheDocument()
    expect(within(steps).getByRole('button', { name: TRIAGE_RE })).toHaveTextContent('Took 1 min')
    expect(steps).toHaveTextContent('Not reached: “Is it urgent?”.')

    await userEvent.click(within(steps).getByRole('button', { name: TRIAGE_RE }))

    const detail = screen.getByRole('complementary', { name: BLOCK_DETAILS })

    expect(within(detail).getByText('Got')).toBeInTheDocument()
    expect(within(detail).getByText('Triage Charged twice')).toBeInTheDocument()
    expect(await within(detail).findByText('Notion')).toBeInTheDocument()
    expect(within(detail).getByText('Error')).toBeInTheDocument()
    expect(within(detail).getByText('The model timed out.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: GO_ON }))

    expect(await screen.findByRole('heading', { name: 'My order arrived broken' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'It failed here' })).toBeNull()
  })

  it('runs the flow now and opens the new run', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    let runs = [done]
    const started = { ...done, id: 10, status: FLOW_RUN_RUNNING, steps: [], trigger: { subject: 'Size question' } }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: () => respond({ graph: flow.graph, runs }),
      [POST_RUN]: () => {
        runs = [started, done]

        return respond({ run: started }, 202)
      },
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(await screen.findByRole('textbox', { name: 'Zendesk ticket' }), '48209')
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(await screen.findByRole('heading', { name: 'Size question' })).toBeInTheDocument()
    expect(screen.getByText('No block has finished yet.')).toBeInTheDocument()

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)
    expect(posts[0][0]).toMatch(RUNS_URL_RE)
    expect(JSON.parse(posts[0][1].body)).toEqual({ ticket: '48209' })
  })

  it('stops a waiting run and shows it as stopped', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }], lines: [] },
    }
    const waiting = {
      id: 6,
      status: FLOW_RUN_WAITING,
      isTest: false,
      error: null,
      trigger: { subject: 'Size question' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Size question' } }],
      waitingAt: [],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const stopped = { ...waiting, status: FLOW_RUN_STOPPED }
    let runs = [waiting]

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: () => respond({ graph: flow.graph, runs }),
      [POST_STOP]: () => {
        runs = [stopped]

        return respond({ run: stopped })
      },
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Stop the run' }))

    const steps = screen.getByRole('region', { name: STEPS })

    expect(await within(steps).findByText(FLOW_RUN_LABELS[FLOW_RUN_STOPPED])).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop the run' })).toBeNull()

    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(posts).toHaveLength(1)
    expect(posts[0][0]).toMatch(STOP_URL_RE)
    expect(posts[0][1]).toEqual({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
  })

  it('stays on the page you moved to when a run you started comes back', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }], lines: [] },
    }
    const started = {
      id: 12,
      status: FLOW_RUN_RUNNING,
      error: null,
      trigger: { subject: 'Size question' },
      steps: [],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    let runs = []
    let finishRun

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: () => respond({ graph: flow.graph, runs }),
      [POST_RUN]: () => {
        return new Promise(resolve => {
          finishRun = () => resolve(respond({ run: started }, 202))
        })
      },
    })

    render(
      <MemoryRouter initialEntries={[flowRunsPath(3)]}>
        <Routes>
          <Route path={ROUTES.FLOW_RUNS} element={<FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />} />
          <Route path={ROUTES.FLOW} element={<p>The editor</p>} />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.type(await screen.findByRole('textbox', { name: 'Zendesk ticket' }), '48209')
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))
    await userEvent.click(screen.getByRole('link', { name: 'Editor' }))

    runs = [started]

    await act(async () => {
      finishRun()
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    const runLoads = global.fetch.mock.calls.filter(
      ([url, options]) => options.method === 'GET' && RUNS_URL_RE.test(url)
    )

    expect(screen.getByText('The editor')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Size question' })).toBeNull()
    expect(runLoads).toHaveLength(2)
  })

  it('names what an agent given a list still reads: every repo unless it names some, and the sources nobody can turn off', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          {
            id: 'b',
            type: FLOW_AGENT_BLOCK,
            title: 'Triage',
            values: { sources: [`${FLOW_INTEGRATION_PREFIX}notion`] },
          },
          {
            id: 'c',
            type: FLOW_AGENT_BLOCK,
            title: 'Find the bug',
            values: {
              sources: ['reveni-io/backend', `${FLOW_INTEGRATION_PREFIX}notion`, `${FLOW_INTEGRATION_PREFIX}sentry`],
            },
          },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'b', port: FLOW_OUT_PORT, values: { summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_OUT_PORT, values: { cause: 'A race.' } },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [done] }),
      [GET_INTEGRATIONS]: respond({
        integrations: [
          { id: 'github', name: 'GitHub', selectable: false },
          { id: 'notion', name: 'Notion', selectable: true },
          { id: 'shopify', name: 'Shopify', selectable: true },
          { id: 'shortcut', name: 'Shortcut', selectable: false },
          { id: 'sentry', name: 'Sentry', selectable: false },
          { id: 'web-search', name: 'Web search', selectable: false },
        ],
      }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })
    const detail = screen.getByRole('complementary', { name: BLOCK_DETAILS })

    expect(await within(detail).findByText('Notion, GitHub, Shortcut, Sentry, Web search')).toBeInTheDocument()

    await userEvent.click(within(steps).getByRole('button', { name: FIND_THE_BUG_RE }))

    expect(within(detail).getByText('reveni-io/backend, Notion, Sentry, Shortcut, Web search')).toBeInTheDocument()
  })

  it('names every source an agent that was given none could read', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [done] }),
      [GET_INTEGRATIONS]: respond({
        integrations: [
          { id: 'notion', name: 'Notion', selectable: true },
          { id: 'shopify', name: 'Shopify', selectable: true },
          { id: 'web', name: 'Web', selectable: false },
        ],
      }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })

    await userEvent.click(within(steps).getByRole('button', { name: TRIAGE_RE }))

    const detail = screen.getByRole('complementary', { name: BLOCK_DETAILS })

    expect(within(detail).getByText('Looked at')).toBeInTheDocument()
    expect(await within(detail).findByText('Notion, Shopify, Web')).toBeInTheDocument()
  })

  it('shows the flow with where the run waits, and opens what a block gave from it', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const waiting = { ...done, id: 6, status: FLOW_RUN_WAITING, steps: done.steps.slice(0, 2), waitingAt: ['c'] }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [waiting] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const diagram = await screen.findByRole('region', { name: DIAGRAM_REGION })
    const detail = screen.getByRole('complementary', { name: BLOCK_DETAILS })

    expect(within(diagram).getAllByText(FLOW_RUN_LABELS[FLOW_RUN_DONE])).toHaveLength(2)
    expect(within(diagram).getByText(FLOW_RUN_LABELS[FLOW_RUN_WAITING])).toBeInTheDocument()

    await userEvent.click(within(diagram).getByRole('button', { name: 'Open b' }))

    expect(within(detail).getByRole('heading', { name: 'Triage' })).toBeInTheDocument()

    await userEvent.click(within(diagram).getByRole('button', { name: 'Open c' }))

    expect(within(detail).getByRole('heading', { name: 'Triage' })).toBeInTheDocument()

    await userEvent.click(within(diagram).getByRole('button', { name: 'Open a' }))

    expect(within(detail).getByRole('heading', { name: 'New tickets' })).toBeInTheDocument()
  })

  it('says why its runs cannot be loaded, without saying it never ran', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ error: 'Failed.' }, 500),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed.')).toBeInTheDocument()
    expect(screen.queryByText(NO_RUNS)).toBeNull()
  })

  it('waits for the runs before it says the flow has not run yet', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    let answerRuns = null

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: () => {
        return new Promise(resolve => {
          answerRuns = resolve
        })
      },
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await waitFor(() => expect(answerRuns).not.toBeNull())

    expect(screen.getByText(LOADING)).toBeInTheDocument()
    expect(screen.queryByText(NO_RUNS)).toBeNull()

    answerRuns(respond({ graph: null, runs: [] }))

    expect(await screen.findByText(NO_RUNS)).toBeInTheDocument()
  })

  it('keeps the place of what a block gave before any block finished, so the diagram does not shrink when one does', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    vi.useFakeTimers({ shouldAdvanceTime: true })

    const started = { ...done, status: FLOW_RUN_RUNNING, steps: [] }
    const finished = { ...started, steps: done.steps.slice(0, 1) }
    const responses = [respond({ graph: flow.graph, runs: [started] })]

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: () => responses.shift() ?? respond({ graph: flow.graph, runs: [finished] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('No block has finished yet.')).toBeInTheDocument()

    const detail = screen.getByRole('complementary', { name: BLOCK_DETAILS })
    const diagram = screen.getByRole('region', { name: DIAGRAM_REGION })

    expect(detail).toBeEmptyDOMElement()
    expect(within(diagram).getByText(FITS_ALL)).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(await within(detail).findByText('Gave')).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: BLOCK_DETAILS })).toBe(detail)
    expect(within(diagram).getByText(FITS_ALL)).toBeInTheDocument()
  })

  it('draws the diagram afresh for each run picked, so it fits the blocks that run had', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const before = { blocks: flow.graph.blocks.slice(0, 2), lines: [] }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({
        graph: flow.graph,
        runs: [broken, { ...done, graph: before, steps: done.steps.slice(0, 2) }],
      }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const list = await screen.findByRole('navigation', { name: RUNS })

    expect(within(screen.getByRole('region', { name: DIAGRAM_REGION })).getByText(FITS_ALL)).toBeInTheDocument()

    await userEvent.click(within(list).getByRole('button', { name: ORDER_BROKEN_RE }))

    const diagram = screen.getByRole('region', { name: DIAGRAM_REGION })

    expect(within(diagram).getByText('Fits a, b')).toBeInTheDocument()
    expect(within(diagram).getByText('Triage')).toBeInTheDocument()
    expect(within(diagram).queryByText('Is it urgent?')).toBeNull()
  })

  it('opens the run the address names', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [broken, done] }),
    })

    render(
      <MemoryRouter initialEntries={[flowRunPath(3, 8)]}>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'My order arrived broken' })).toBeInTheDocument()
  })

  it('says when the run the address names is not in the list, and shows the newest one', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [broken, done] }),
    })

    render(
      <MemoryRouter initialEntries={[flowRunPath(3, 99)]}>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(
      await screen.findByText(
        'The run that link opens is not in this list: tests and older runs are left out. This is the newest one.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()
  })

  it('draws a run that ran with the flow as it is now with the graph sent with the runs, not the one loaded first', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const graph = {
      blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'Tickets saved in another tab' }],
      lines: [],
    }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph, runs: [{ ...done, steps: done.steps.slice(0, 1) }] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })

    expect(within(steps).getByRole('button', { name: SAVED_IN_ANOTHER_TAB_RE })).toBeInTheDocument()
  })

  it('offers to go on only from a block the flow still has, since it goes on with the flow as it is now', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const asItRan = {
      blocks: [...flow.graph.blocks, { id: 'x', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team' }],
      lines: [],
    }
    const failed = { ...broken, graph: asItRan, steps: [...broken.steps, { blockId: 'x', error: 'Slack is down.' }] }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [failed] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })

    expect(within(steps).getByRole('button', { name: TELL_THE_TEAM_RE })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: GO_ON })).toBeNull()
  })

  it('shows a run with the blocks it ran with, even after the flow changed', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const done = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived broken' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { urgency: 'high', summary: 'Two items missing.' } },
        { blockId: 'c', port: FLOW_YES_PORT, values: {} },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const graph = { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'Tickets as they were' }], lines: [] }
    const old = { ...done, graph, steps: done.steps.slice(0, 1) }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [old] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const steps = await screen.findByRole('region', { name: STEPS })

    expect(within(steps).getByRole('button', { name: TICKETS_AS_THEY_WERE_RE })).toBeInTheDocument()
    expect(steps).not.toHaveTextContent('Not reached')
  })

  it('does not offer to go on again from a run that already went on', async () => {
    const flow = {
      id: 3,
      name: 'Urgent tickets to Slack',
      graph: {
        blocks: [
          { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
          { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
          { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
        ],
        lines: [],
      },
    }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const steps = [...broken.steps, { blockId: 'b', error: 'The model timed out.' }]
    const continued = { ...broken, steps, continuedAt: '2026-12-18T12:30:00.000Z' }

    mockApi({
      [GET_FLOW]: respond({ flow }),
      [GET_RUNS]: respond({ graph: flow.graph, runs: [continued] }),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: GO_ON })).toBeNull()
  })

  it('says when the flow cannot be loaded', async () => {
    mockApi({ [GET_FLOW]: respond({ error: 'Flow not found.' }, 404) })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText(LOADING)).toBeInTheDocument()
    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
  })
})
