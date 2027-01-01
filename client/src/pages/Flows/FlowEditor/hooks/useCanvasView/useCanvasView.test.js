import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { toEdge, toNode } from '../../../flow-graph.js'
import { useCanvasView } from './useCanvasView.js'

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', values: {} }
const CHECK = { id: 'b', type: 'condition', title: 'Is it urgent?', ref: 'check', values: {} }
const REPLY = { id: 'c', type: 'zendesk_note', title: 'Note', ref: 'note', values: {} }
const TO_CHECK = { from: 'a', port: 'out', to: 'b', max: null }

const NODES = [START, CHECK, REPLY].map(toNode)
const EDGES = [TO_CHECK].map(toEdge)

const MARKS = { blocks: { a: 'done', b: 'waiting' }, ports: new Set(['a:out']) }

describe('useCanvasView', () => {
  it('marks the blocks and lines a run went through', () => {
    const { result } = renderHook(() => useCanvasView({ nodes: NODES, edges: EDGES, marks: MARKS, palette: null }))

    expect(result.current.lines).toEqual([TO_CHECK])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual(['done', 'waiting', null])
    expect(result.current.shownEdges.map(edge => edge.animated)).toEqual([true])
  })

  it('knows the flow has its start and offers the blocks a new line can reach', () => {
    const { result } = renderHook(() => {
      return useCanvasView({ nodes: NODES, edges: EDGES, marks: null, palette: { from: 'b', port: 'yes' } })
    })

    expect(result.current.hasStart).toBe(true)
    expect(result.current.targets).toEqual([REPLY])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual([null, null, null])
  })

  it('offers no blocks to join when the palette was not opened from a dot', () => {
    const { result } = renderHook(() => useCanvasView({ nodes: [toNode(CHECK)], edges: [], marks: null, palette: {} }))

    expect(result.current.hasStart).toBe(false)
    expect(result.current.targets).toEqual([])
  })
})
