import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FlowCanvas from './FlowCanvas.jsx'
import { toEdge, toNode } from '../../flow-graph.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_LABELS,
  FLOW_RUN_WAITING,
  FLOW_ZENDESK_TICKETS_BLOCK,
  FLOW_ZENDESK_TICKETS_TITLE,
} from '../../../../constants.js'

vi.mock('@xyflow/react', () => {
  return {
    ReactFlow: function ReactFlow({ nodes, edges, nodeTypes, isValidConnection, onConnect, onConnectEnd }) {
      function handleDrawLine() {
        const connections = [
          { source: 'b', sourceHandle: FLOW_OUT_PORT, target: 'a' },
          { source: 'b', sourceHandle: FLOW_OUT_PORT, target: 'c' },
        ]

        connections.filter(connection => isValidConnection(connection)).forEach(connection => onConnect(connection))
      }

      return (
        <div data-testid="flow">
          {edges.map(edge => {
            return <span key={edge.id} data-testid={`line-${edge.id}`} data-animated={edge.animated} />
          })}
          {nodes.map(node => {
            const NodeComponent = nodeTypes[node.type]

            return <NodeComponent key={node.id} data={node.data} selected={node.selected} />
          })}
          <button type="button" onClick={handleDrawLine}>
            Draw a line
          </button>
          <button
            type="button"
            onClick={() => onConnectEnd(null, { toNode: { id: 'c' }, fromHandle: { type: 'source' } })}
          >
            Drop a line on a block
          </button>
          <button type="button" onClick={() => onConnectEnd(null, { toNode: null, fromHandle: { type: 'target' } })}>
            Drop a line from an entry
          </button>
        </div>
      )
    },
    Background: function Background() {
      return null
    },
    Controls: function Controls() {
      return null
    },
    Handle: function Handle({ children }) {
      return <span>{children}</span>
    },
    Position: { Left: 'left', Right: 'right' },
    useUpdateNodeInternals: function useUpdateNodeInternals() {
      return vi.fn()
    },
  }
})

const ZENDESK_TICKETS_RE = new RegExp(FLOW_ZENDESK_TICKETS_TITLE)

describe('FlowCanvas', () => {
  it('shows the blocks with the way out after the tries of the picked one', () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 0, y: 0, values: {} }
    const back = { from: 'c', port: FLOW_NO_PORT, to: 'a', max: 2 }
    const nodes = [toNode(start), { ...toNode(check), selected: true }]

    render(
      <FlowCanvas
        nodes={nodes}
        edges={[toEdge(back)]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onAdd={vi.fn()}
      />
    )

    expect(screen.getByText('New tickets')).toBeInTheDocument()
    expect(screen.getByText('After 2')).toBeInTheDocument()
  })

  it('refuses a line into the start and draws the others', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const draft = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft', x: 0, y: 0, values: {} }
    const review = { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review', x: 0, y: 0, values: {} }
    const nodes = [start, draft, review].map(toNode)
    const onConnect = vi.fn()
    const onPalette = vi.fn()

    render(<FlowCanvas nodes={nodes} edges={[]} onConnect={onConnect} onPalette={onPalette} onAdd={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Draw a line' }))
    await userEvent.click(screen.getByRole('button', { name: 'Drop a line on a block' }))
    await userEvent.click(screen.getByRole('button', { name: 'Drop a line from an entry' }))

    expect(onConnect).toHaveBeenCalledTimes(1)
    expect(onConnect).toHaveBeenCalledWith({ source: 'b', sourceHandle: FLOW_OUT_PORT, target: 'c' })
    expect(onPalette).not.toHaveBeenCalled()
  })

  it('asks for the start of an empty flow and opens and closes the list of blocks', async () => {
    const onPalette = vi.fn()
    const onAdd = vi.fn()

    const { rerender } = render(<FlowCanvas nodes={[]} edges={[]} onPalette={onPalette} onAdd={onAdd} />)

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))

    expect(screen.getByText('Add the block that starts the flow.')).toBeInTheDocument()
    expect(onPalette).toHaveBeenCalledTimes(1)
    expect(onPalette).toHaveBeenLastCalledWith({})

    rerender(<FlowCanvas nodes={[]} edges={[]} palette={{}} onPalette={onPalette} onAdd={onAdd} />)

    await userEvent.click(screen.getByRole('button', { name: ZENDESK_TICKETS_RE }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd).toHaveBeenCalledWith(FLOW_ZENDESK_TICKETS_BLOCK)
    expect(onPalette).toHaveBeenCalledTimes(2)
    expect(onPalette).toHaveBeenLastCalledWith(null)

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))

    expect(onPalette).toHaveBeenLastCalledWith(null)
    expect(onPalette).toHaveBeenCalledTimes(3)
  })

  it('marks the blocks and lines the last test went through, and holds the test bar', () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 0, y: 0, values: {} }
    const back = { from: 'c', port: FLOW_NO_PORT, to: 'a', max: 2 }
    const nodes = [toNode(start), toNode(check)]
    const edges = [toEdge({ from: 'a', port: FLOW_OUT_PORT, to: 'c' }), toEdge(back)]
    const marks = { blocks: { a: FLOW_RUN_DONE, c: FLOW_RUN_WAITING }, ports: new Set([`a:${FLOW_OUT_PORT}`]) }

    render(
      <FlowCanvas nodes={nodes} edges={edges} marks={marks} onAdd={vi.fn()}>
        <p>The test bar</p>
      </FlowCanvas>
    )

    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_DONE])).toBeInTheDocument()
    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_WAITING])).toBeInTheDocument()
    expect(screen.getByTestId(`line-${edges[0].id}`)).toHaveAttribute('data-animated', 'true')
    expect(screen.getByTestId(`line-${edges[1].id}`)).toHaveAttribute('data-animated', 'false')
    expect(screen.getByText('The test bar')).toBeInTheDocument()
  })
})
