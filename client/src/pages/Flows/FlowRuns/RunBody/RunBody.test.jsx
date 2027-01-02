import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunBody from './RunBody.jsx'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_YES_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../constants.js'

vi.mock('@xyflow/react', () => {
  return {
    ReactFlow: function ReactFlow({ nodes, onNodeClick }) {
      return (
        <div>
          {nodes.map(node => (
            <button key={node.id} type="button" onClick={event => onNodeClick(event, node)}>
              Open {node.id}
            </button>
          ))}
        </div>
      )
    },
    Background: function Background() {
      return null
    },
    Controls: function Controls() {
      return null
    },
  }
})

const STEPS_LABEL = 'Steps'
const DETAIL_LABEL = 'What the block got and gave'

const CHARGED_TWICE_RE = /Charged twice/
const URGENT_STEP_RE = /Is it urgent\?/
const BROKEN_ORDER_RE = /My order arrived broken/
const NEW_TICKETS_STEP_RE = /New tickets/
const TRIAGE_STEP_RE = /Triage/

describe('RunBody', () => {
  it('lists the runs with the one shown pressed, and opens another when it is picked', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }], lines: [] }
    const broken = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [],
      startedAt: '2026-12-18T12:20:00.000Z',
    }
    const done = {
      ...broken,
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'My order arrived broken' },
    }
    const onPickRun = vi.fn()

    render(
      <RunBody
        runs={[broken, done]}
        run={broken}
        step={null}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={onPickRun}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    const list = screen.getByRole('navigation', { name: 'Runs' })

    expect(within(list).getByRole('button', { name: CHARGED_TWICE_RE })).toHaveAttribute('aria-pressed', 'true')
    expect(within(list).getByRole('button', { name: CHARGED_TWICE_RE })).toHaveTextContent(
      'Failed: Slack said not_in_channel.'
    )
    expect(within(list).getByRole('button', { name: BROKEN_ORDER_RE })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()

    await userEvent.click(within(list).getByRole('button', { name: BROKEN_ORDER_RE }))

    expect(onPickRun).toHaveBeenCalledTimes(1)
    expect(onPickRun).toHaveBeenCalledWith(8)
  })

  it('shows each block that ran with where it went and how long it waited, and picks one', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
        { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
      ],
      lines: [],
    }
    const first = { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Charged twice' } }
    const run = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [first, { blockId: 'c', port: FLOW_YES_PORT, values: {}, waited: 34_000 }],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const onPickStep = vi.fn()

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={first}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={onPickStep}
        onPickBlock={vi.fn()}
      />
    )

    const steps = screen.getByRole('region', { name: STEPS_LABEL })

    expect(within(steps).getByRole('button', { name: NEW_TICKETS_STEP_RE })).toHaveAttribute('aria-pressed', 'true')
    expect(within(steps).getByRole('button', { name: URGENT_STEP_RE })).toHaveTextContent('Went to YesWaited 34 s')
    expect(within(steps).getByRole('button', { name: URGENT_STEP_RE })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(within(steps).getByRole('button', { name: URGENT_STEP_RE }))

    expect(onPickStep).toHaveBeenCalledTimes(1)
    expect(onPickStep).toHaveBeenCalledWith(1)
  })

  it('says on the step of an agent that ran out of turns that it answered with what it had', () => {
    const graph = { blocks: [{ id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' }], lines: [] }
    const run = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [
        { blockId: 'b', port: FLOW_OUT_PORT, values: { summary: 'Charged twice.' }, took: 12_400, wrappedUp: true },
      ],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={null}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    const steps = screen.getByRole('region', { name: STEPS_LABEL })

    expect(within(steps).getByRole('button', { name: TRIAGE_STEP_RE })).toHaveTextContent(
      'Took 12 sRan out of turns, so it answered with what it had'
    )
  })

  it('shows what the picked block got, the sources its agent read and what it gave', () => {
    const graph = {
      blocks: [{ id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', values: { sources: ['notion', 'shopify'] } }],
      lines: [],
    }
    const step = { blockId: 'b', port: FLOW_OUT_PORT, got: 'Charged twice', values: { urgency: 'high' } }
    const run = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [step],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const describeSources = vi.fn().mockReturnValue('Notion, Shopify')

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={step}
        graph={graph}
        hasRunsError={false}
        describeSources={describeSources}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    const detail = screen.getByRole('complementary', { name: DETAIL_LABEL })

    expect(within(detail).getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
    expect(detail).toHaveTextContent('GotCharged twiceLooked atNotion, ShopifyGaveurgency: high')
    expect(describeSources).toHaveBeenCalledTimes(1)
    expect(describeSources).toHaveBeenCalledWith(['notion', 'shopify'])
  })

  it('shows why a block failed in place of what it gave', () => {
    const graph = { blocks: [{ id: 'd', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team' }], lines: [] }
    const step = { blockId: 'd', error: 'Slack said not_in_channel.' }
    const run = {
      id: 9,
      status: FLOW_RUN_FAILED,
      error: 'Slack said not_in_channel.',
      trigger: { subject: 'Charged twice' },
      steps: [step],
      startedAt: '2026-12-18T12:20:00.000Z',
    }

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={step}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    const detail = screen.getByRole('complementary', { name: DETAIL_LABEL })

    expect(detail).toHaveTextContent('Tell the teamErrorSlack said not_in_channel.')
    expect(within(detail).queryByText('Gave')).not.toBeInTheDocument()
    expect(within(detail).queryByText('Looked at')).not.toBeInTheDocument()
  })

  it('keeps an empty place for what a block gave while no block has finished', () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }], lines: [] }
    const run = {
      id: 8,
      status: FLOW_RUN_RUNNING,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={null}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    expect(screen.getByText('No block has finished yet.')).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: DETAIL_LABEL })).toBeEmptyDOMElement()
  })

  it('names the blocks a finished run never reached', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage' },
      ],
      lines: [],
    }
    const step = { blockId: 'a', port: FLOW_OUT_PORT, values: {} }
    const run = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [step],
      startedAt: '2026-12-18T11:00:00.000Z',
    }

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={step}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    expect(screen.getByText('Not reached: “Triage”. This run went the other way.')).toBeInTheDocument()
  })

  it('opens what a block gave when it is picked on the diagram, and shows what it is handed under the status', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }], lines: [] }
    const run = {
      id: 8,
      status: FLOW_RUN_FAILED,
      error: 'Zendesk said no.',
      trigger: { subject: 'Charged twice' },
      steps: [],
      startedAt: '2026-12-18T11:00:00.000Z',
    }
    const onPickBlock = vi.fn()

    render(
      <RunBody
        runs={[run]}
        run={run}
        step={null}
        graph={graph}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={onPickBlock}
      >
        <p>Go on from here</p>
      </RunBody>
    )

    expect(screen.getByRole('region', { name: STEPS_LABEL })).toHaveTextContent(
      'Failed: Zendesk said no.Go on from here'
    )

    await userEvent.click(within(screen.getByRole('region', { name: 'Flow' })).getByRole('button', { name: 'Open a' }))

    expect(onPickBlock).toHaveBeenCalledTimes(1)
    expect(onPickBlock).toHaveBeenCalledWith('a')
  })

  it('says the flow has not run yet when there is no run', () => {
    render(
      <RunBody
        runs={[]}
        run={null}
        step={null}
        graph={{ blocks: [], lines: [] }}
        hasRunsError={false}
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    expect(screen.getByText('No runs yet. Run it now, or turn it on and it runs on its own.')).toBeInTheDocument()
  })

  it('shows nothing when the runs could not be loaded, so it never says the flow has not run', () => {
    const { container } = render(
      <RunBody
        runs={[]}
        run={null}
        step={null}
        graph={{ blocks: [], lines: [] }}
        hasRunsError
        describeSources={vi.fn()}
        onPickRun={vi.fn()}
        onPickStep={vi.fn()}
        onPickBlock={vi.fn()}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
