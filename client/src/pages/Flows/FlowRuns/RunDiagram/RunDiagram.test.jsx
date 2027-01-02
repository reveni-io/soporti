import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunDiagram from './RunDiagram.jsx'
import {
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_LABELS,
  FLOW_RUN_STOPPED,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../constants.js'

vi.mock('@xyflow/react', () => {
  return {
    ReactFlow: function ReactFlow({ nodes, edges, nodeTypes, onNodeClick }) {
      return (
        <div>
          {edges.map(edge => {
            return <span key={edge.id}>{`Line ${edge.id}: ${edge.animated ? 'taken' : 'not taken'}`}</span>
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

describe('RunDiagram', () => {
  it('shows the flow with each block marked and the lines the run took, and picks a block', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const slack = {
      id: 's',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 280,
      y: 0,
      values: {},
    }
    const note = {
      id: 'n',
      type: FLOW_ZENDESK_NOTE_BLOCK,
      title: 'Leave a note',
      ref: 'note',
      x: 280,
      y: 120,
      values: {},
    }
    const onPickBlock = vi.fn()
    const graph = {
      blocks: [start, slack, note],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 's', max: null },
        { from: 's', port: FLOW_OUT_PORT, to: 'n', max: null },
      ],
    }

    render(
      <RunDiagram
        graph={graph}
        marks={{ blocks: { a: FLOW_RUN_DONE, s: FLOW_RUN_STOPPED }, ports: new Set([`a:${FLOW_OUT_PORT}`]) }}
        onPickBlock={onPickBlock}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Open s' }))

    expect(screen.getByRole('region', { name: 'Flow' })).toHaveTextContent('Leave a note')
    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_DONE])).toBeInTheDocument()
    expect(screen.getByText(FLOW_RUN_LABELS[FLOW_RUN_STOPPED])).toBeInTheDocument()
    expect(screen.getByText('Line a out s: taken')).toBeInTheDocument()
    expect(screen.getByText('Line s out n: not taken')).toBeInTheDocument()
    expect(onPickBlock).toHaveBeenCalledTimes(1)
    expect(onPickBlock).toHaveBeenCalledWith('s')
  })
})
