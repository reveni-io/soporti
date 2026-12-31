import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunDiagram from './RunDiagram.jsx'

vi.mock('@xyflow/react', () => {
  return {
    ReactFlow: ({ nodes, edges, nodeTypes, onNodeClick }) => {
      return (
        <div>
          {edges.map(edge => {
            return <span key={edge.id} data-testid={`line-${edge.id}`} data-animated={edge.animated} />
          })}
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
    useUpdateNodeInternals: () => vi.fn(),
  }
})

describe('RunDiagram', () => {
  it('shows the flow with each block marked and the lines the run took, and picks a block', async () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 0, y: 0, values: {} }
    const slack = { id: 's', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 280, y: 0, values: {} }
    const note = { id: 'n', type: 'zendesk_note', title: 'Leave a note', ref: 'note', x: 280, y: 120, values: {} }
    const onPickBlock = vi.fn()
    const graph = {
      blocks: [start, slack, note],
      lines: [
        { from: 'a', port: 'out', to: 's', max: null },
        { from: 's', port: 'out', to: 'n', max: null },
      ],
    }

    render(
      <RunDiagram
        graph={graph}
        marks={{ blocks: { a: 'done', s: 'stopped' }, ports: new Set(['a:out']) }}
        onPickBlock={onPickBlock}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Open s' }))

    expect(screen.getByRole('region', { name: 'Flow' })).toHaveTextContent('Leave a note')
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Stopped')).toBeInTheDocument()
    expect(screen.getByTestId('line-a out s')).toHaveAttribute('data-animated', 'true')
    expect(screen.getByTestId('line-s out n')).toHaveAttribute('data-animated', 'false')
    expect(onPickBlock).toHaveBeenCalledTimes(1)
    expect(onPickBlock).toHaveBeenCalledWith('s')
  })
})
