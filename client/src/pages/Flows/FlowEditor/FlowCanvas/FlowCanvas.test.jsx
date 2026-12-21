import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FlowCanvas from './FlowCanvas.jsx'
import { toEdge, toNode } from '../flow-graph.js'

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ nodes, nodeTypes, isValidConnection, onConnect }) => (
    <div data-testid="flow">
      {nodes.map(node => {
        const NodeComponent = nodeTypes[node.type]

        return <NodeComponent key={node.id} data={node.data} selected={node.selected} />
      })}
      <button
        type="button"
        onClick={() => {
          const connection = { source: 'b', sourceHandle: 'out', target: 'a' }
          if (!isValidConnection(connection)) onConnect({ source: 'b', sourceHandle: 'out', target: 'c' })
        }}
      >
        Draw a line
      </button>
    </div>
  ),
  Background: () => null,
  Controls: () => null,
  Handle: ({ id, children }) => <span data-testid={`port-${id ?? 'in'}`}>{children}</span>,
  Position: { Left: 'left', Right: 'right' },
}))

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 0, y: 0, values: {} }
const CHECK = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 0, y: 0, values: {} }
const BACK = { from: 'c', port: 'no', to: 'a', max: 2 }

describe('FlowCanvas', () => {
  it('shows the blocks with the way out after the tries of the picked one', () => {
    const nodes = [toNode(START), { ...toNode(CHECK), selected: true }]

    render(
      <FlowCanvas
        nodes={nodes}
        edges={[toEdge(BACK)]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onAdd={vi.fn()}
      />
    )

    expect(screen.getByText('New tickets')).toBeInTheDocument()
    expect(screen.getByTestId('port-spent')).toHaveTextContent('After 2')
  })

  it('refuses a line into the start and draws the others', async () => {
    const onConnect = vi.fn()

    render(<FlowCanvas nodes={[toNode(START)]} edges={[]} onConnect={onConnect} onAdd={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Draw a line' }))

    expect(onConnect).toHaveBeenCalledWith({ source: 'b', sourceHandle: 'out', target: 'c' })
  })

  it('asks for the start of an empty flow and adds blocks from the list', async () => {
    const onAdd = vi.fn()

    render(<FlowCanvas nodes={[]} edges={[]} onAdd={onAdd} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))
    await userEvent.click(screen.getByRole('button', { name: /Zendesk tickets/ }))

    expect(screen.getByText('Add the block that starts the flow.')).toBeInTheDocument()
    expect(onAdd).toHaveBeenCalledWith('zendesk_tickets')
    expect(screen.queryByRole('dialog', { name: 'Add block' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Add block' })).toBeNull()
  })
})
