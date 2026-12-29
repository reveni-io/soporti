import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlowRuns from './FlowRuns.jsx'

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ nodes, nodeTypes, onNodeClick }) => {
    return (
      <div>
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
  Background: () => null,
  Controls: () => null,
  Handle: () => null,
  Position: { Left: 'left', Right: 'right' },
}))

const FLOW = {
  id: 3,
  name: 'Urgent tickets to Slack',
  graph: {
    blocks: [
      { id: 'a', type: 'zendesk_tickets', title: 'New tickets' },
      { id: 'b', type: 'agent', title: 'Triage' },
      { id: 'c', type: 'condition', title: 'Is it urgent?' },
    ],
    lines: [],
  },
}
const BROKEN = {
  id: 9,
  status: 'failed',
  error: 'Slack said not_in_channel.',
  trigger: { subject: 'Charged twice' },
  steps: [{ blockId: 'a', port: 'out', values: { subject: 'Charged twice' } }],
  startedAt: '2026-12-18T12:20:00.000Z',
}
const DONE = {
  id: 8,
  status: 'done',
  error: null,
  trigger: { subject: 'My order arrived broken' },
  steps: [
    { blockId: 'a', port: 'out', values: { subject: 'My order arrived broken' } },
    { blockId: 'b', port: 'out', values: { urgency: 'high', summary: 'Two items missing.' } },
    { blockId: 'c', port: 'yes', values: {} },
  ],
  startedAt: '2026-12-18T11:00:00.000Z',
}

const RUNS_URL_RE = /\/api\/flows\/3\/runs$/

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

describe('FlowRuns', () => {
  it('shows the last run first, with why it failed', async () => {
    mockApi({ 'GET /api/flows/3': respond({ flow: FLOW }), 'GET /api/flows/3/runs': respond({ runs: [BROKEN, DONE] }) })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Urgent tickets to Slack' })).toBeInTheDocument()
    const list = screen.getByRole('navigation', { name: 'Runs' })
    expect(within(list).getByRole('button', { name: /Charged twice/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('region', { name: 'Steps' })).toHaveTextContent('Failed: Slack said not_in_channel.')
    expect(screen.getByRole('complementary', { name: 'What the block got and gave' })).toHaveTextContent(
      'subject: Charged twice'
    )
  })

  it('opens another run and shows what each of its blocks gave', async () => {
    mockApi({ 'GET /api/flows/3': respond({ flow: FLOW }), 'GET /api/flows/3/runs': respond({ runs: [BROKEN, DONE] }) })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const list = await screen.findByRole('navigation', { name: 'Runs' })
    await userEvent.click(within(list).getByRole('button', { name: /My order arrived broken/ }))
    await userEvent.click(screen.getByRole('button', { name: /Triage/ }))

    const steps = screen.getByRole('region', { name: 'Steps' })
    expect(within(steps).getByRole('button', { name: /Is it urgent\?/ })).toHaveTextContent('Went to Yes')
    expect(screen.getByRole('complementary', { name: 'What the block got and gave' })).toHaveTextContent(
      'urgency: high summary: Two items missing.'
    )
  })

  it('goes on from the block that failed, after showing what each block got, read and took', async () => {
    const failed = {
      ...BROKEN,
      id: 7,
      steps: [
        { blockId: 'a', port: 'out', values: { subject: 'Charged twice' }, took: 20 },
        { blockId: 'b', error: 'The model timed out.', got: 'Triage Charged twice', took: 61_000 },
      ],
    }
    const graph = {
      blocks: [
        FLOW.graph.blocks[0],
        { ...FLOW.graph.blocks[1], values: { sources: ['integration:notion'] } },
        FLOW.graph.blocks[2],
      ],
      lines: [],
    }
    const started = { ...DONE, id: 10, status: 'running', steps: failed.steps.slice(0, 1) }
    let runs = [failed]
    mockApi({
      'GET /api/flows/3': respond({ flow: { ...FLOW, graph } }),
      'GET /api/flows/3/runs': () => respond({ runs }),
      'GET /api/integrations': respond({ integrations: [{ id: 'notion', name: 'Notion' }] }),
      'POST /api/flows/3/runs/7/go-on': () => {
        runs = [started, failed]
        return respond({ run: started }, 202)
      },
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const steps = await screen.findByRole('region', { name: 'Steps' })
    expect(screen.getByText('Off, it runs only when you run it')).toBeInTheDocument()
    expect(within(steps).getByRole('button', { name: /Triage/ })).toHaveTextContent('Took 1 min')
    expect(steps).toHaveTextContent('Not reached: “Is it urgent?”.')
    await userEvent.click(within(steps).getByRole('button', { name: /Triage/ }))
    const detail = screen.getByRole('complementary', { name: 'What the block got and gave' })
    expect(within(detail).getByText('Got')).toBeInTheDocument()
    expect(within(detail).getByText('Triage Charged twice')).toBeInTheDocument()
    expect(await within(detail).findByText('Notion')).toBeInTheDocument()
    expect(within(detail).getByText('Error')).toBeInTheDocument()
    expect(within(detail).getByText('The model timed out.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Go on from this block' }))

    expect(await screen.findByRole('heading', { name: 'My order arrived broken' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'It failed here' })).toBeNull()
  })

  it('runs the flow now and opens the new run', async () => {
    let runs = [DONE]
    const started = { ...DONE, id: 10, status: 'running', steps: [], trigger: { subject: 'Size question' } }
    mockApi({
      'GET /api/flows/3': respond({ flow: FLOW }),
      'GET /api/flows/3/runs': () => respond({ runs }),
      'POST /api/flows/3/runs': () => {
        runs = [started, DONE]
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

  it('names every source an agent that was given none could read', async () => {
    mockApi({
      'GET /api/flows/3': respond({ flow: FLOW }),
      'GET /api/flows/3/runs': respond({ runs: [DONE] }),
      'GET /api/integrations': respond({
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
    const steps = await screen.findByRole('region', { name: 'Steps' })
    await userEvent.click(within(steps).getByRole('button', { name: /Triage/ }))

    const detail = screen.getByRole('complementary', { name: 'What the block got and gave' })
    expect(within(detail).getByText('Looked at')).toBeInTheDocument()
    expect(await within(detail).findByText('Notion, Shopify')).toBeInTheDocument()
  })

  it('shows the flow with where the run waits, and opens what a block gave from it', async () => {
    const waiting = { ...DONE, id: 6, status: 'waiting', steps: DONE.steps.slice(0, 2), waitingAt: ['c'] }
    mockApi({ 'GET /api/flows/3': respond({ flow: FLOW }), 'GET /api/flows/3/runs': respond({ runs: [waiting] }) })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const diagram = await screen.findByRole('region', { name: 'Flow' })
    const detail = screen.getByRole('complementary', { name: 'What the block got and gave' })
    await userEvent.click(within(diagram).getByRole('button', { name: 'Open c' }))
    expect(within(detail).getByRole('heading', { name: 'New tickets' })).toBeInTheDocument()
    await userEvent.click(within(diagram).getByRole('button', { name: 'Open b' }))

    expect(within(diagram).getAllByText('Done')).toHaveLength(2)
    expect(within(diagram).getByText('Waiting')).toBeInTheDocument()
    expect(within(detail).getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
  })

  it('says when the flow has not run yet, or its runs cannot be loaded', async () => {
    mockApi({
      'GET /api/flows/3': respond({ flow: FLOW }),
      'GET /api/flows/3/runs': respond({ error: 'Failed.' }, 500),
    })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed.')).toBeInTheDocument()
    expect(screen.getByText('No runs yet. Run it now, or turn it on and it runs on its own.')).toBeInTheDocument()
  })

  it('says when the flow cannot be loaded', async () => {
    mockApi({ 'GET /api/flows/3': respond({ error: 'Flow not found.' }, 404) })

    render(
      <MemoryRouter>
        <FlowRuns flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
  })
})
