import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { toEdge, toNode } from '../../../flow-graph.js'
import { useCanvasView } from './useCanvasView.js'
import {
  FLOW_CONDITION_BLOCK,
  FLOW_MAX_BLOCKS,
  FLOW_MAX_LINES,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_WAITING,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

describe('useCanvasView', () => {
  it('marks the blocks and lines a run went through', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const check = { id: 'b', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const reply = { id: 'c', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Note', ref: 'note', values: {} }
    const toCheck = { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }

    const nodes = [start, check, reply].map(toNode)
    const edges = [toCheck].map(toEdge)

    const marks = { blocks: { a: FLOW_RUN_DONE, b: FLOW_RUN_WAITING }, ports: new Set([`a:${FLOW_OUT_PORT}`]) }

    const { result } = renderHook(() => useCanvasView({ nodes, edges, marks, palette: null }))

    expect(result.current.lines).toEqual([toCheck])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual([FLOW_RUN_DONE, FLOW_RUN_WAITING, null])
    expect(result.current.shownEdges.map(edge => edge.animated)).toEqual([true])
  })

  it('knows the flow has its start and offers the blocks a new line can reach', () => {
    const start = { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket', values: {} }
    const check = { id: 'b', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }
    const reply = { id: 'c', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Note', ref: 'note', values: {} }
    const toCheck = { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }

    const nodes = [start, check, reply].map(toNode)
    const edges = [toCheck].map(toEdge)

    const { result } = renderHook(() => {
      return useCanvasView({ nodes, edges, marks: null, palette: { from: 'b', port: FLOW_YES_PORT } })
    })

    expect(result.current.hasStart).toBe(true)
    expect(result.current.targets).toEqual([reply])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual([null, null, null])
  })

  it('offers no blocks to join when the palette was not opened from a dot', () => {
    const check = { id: 'b', type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?', ref: 'check', values: {} }

    const { result } = renderHook(() => useCanvasView({ nodes: [toNode(check)], edges: [], marks: null, palette: {} }))

    expect(result.current.hasStart).toBe(false)
    expect(result.current.targets).toEqual([])
  })

  it('knows when the flow has as many blocks or as many lines as the server takes', () => {
    const blocks = Array.from({ length: FLOW_MAX_BLOCKS }, (_, at) => {
      return { id: `b${at}`, type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Note', ref: `note${at}`, values: {} }
    })
    const lines = Array.from({ length: FLOW_MAX_LINES }, (_, at) => {
      return { from: `b${at % FLOW_MAX_BLOCKS}`, port: FLOW_OUT_PORT, to: `b${at}`, max: null }
    })

    const { result, rerender } = renderHook(
      ({ nodes, edges }) => useCanvasView({ nodes, edges, marks: null, palette: null }),
      {
        initialProps: { nodes: blocks.slice(1).map(toNode), edges: lines.slice(1).map(toEdge) },
      }
    )

    expect(result.current).toMatchObject({ isBlockFull: false, isLineFull: false })

    rerender({ nodes: blocks.map(toNode), edges: lines.map(toEdge) })

    expect(result.current).toMatchObject({ isBlockFull: true, isLineFull: true })
  })
})
