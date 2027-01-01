import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRunDiagram } from './useRunDiagram.js'
import {
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_WAITING,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

describe('useRunDiagram', () => {
  it('draws the flow with the blocks and lines the run went through', () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const note = {
      id: 'n',
      type: FLOW_ZENDESK_NOTE_BLOCK,
      title: 'Leave a note',
      ref: 'note',
      x: 280,
      y: 0,
      values: {},
    }
    const graph = { blocks: [start, note], lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'n', max: null }] }
    const marks = { blocks: { a: FLOW_RUN_DONE, n: FLOW_RUN_WAITING }, ports: new Set([`a:${FLOW_OUT_PORT}`]) }

    const { result } = renderHook(() => useRunDiagram({ graph, marks }))

    expect(result.current.nodes.map(node => node.data.mark)).toEqual([FLOW_RUN_DONE, FLOW_RUN_WAITING])
    expect(result.current.edges.map(edge => edge.animated)).toEqual([true])
  })
})
