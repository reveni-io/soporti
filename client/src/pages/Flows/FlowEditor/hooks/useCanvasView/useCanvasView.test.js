import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { toEdge, toNode } from '../../../flow-graph.js'
import { useCanvasView } from './useCanvasView.js'

describe('useCanvasView', () => {
  it('marks the blocks and lines a run went through', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', values: {} }
    const check = { id: 'b', type: 'condition', title: 'Is it urgent?', ref: 'check', values: {} }
    const reply = { id: 'c', type: 'zendesk_note', title: 'Note', ref: 'note', values: {} }
    const toCheck = { from: 'a', port: 'out', to: 'b', max: null }
    const nodes = [start, check, reply].map(toNode)
    const edges = [toCheck].map(toEdge)
    const marks = { blocks: { a: 'done', b: 'waiting' }, ports: new Set(['a:out']) }

    const { result } = renderHook(() => useCanvasView({ nodes, edges, marks, palette: null }))

    expect(result.current.lines).toEqual([toCheck])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual(['done', 'waiting', null])
    expect(result.current.shownEdges.map(edge => edge.animated)).toEqual([true])
  })

  it('knows the flow has its start and offers the blocks a new line can reach', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', values: {} }
    const check = { id: 'b', type: 'condition', title: 'Is it urgent?', ref: 'check', values: {} }
    const reply = { id: 'c', type: 'zendesk_note', title: 'Note', ref: 'note', values: {} }
    const toCheck = { from: 'a', port: 'out', to: 'b', max: null }
    const nodes = [start, check, reply].map(toNode)
    const edges = [toCheck].map(toEdge)

    const { result } = renderHook(() => {
      return useCanvasView({ nodes, edges, marks: null, palette: { from: 'b', port: 'yes' } })
    })

    expect(result.current.hasStart).toBe(true)
    expect(result.current.targets).toEqual([reply])
    expect(result.current.shownNodes.map(node => node.data.mark)).toEqual([null, null, null])
  })

  it('offers no blocks to join when the palette was not opened from a dot', () => {
    const check = { id: 'b', type: 'condition', title: 'Is it urgent?', ref: 'check', values: {} }

    const { result } = renderHook(() => useCanvasView({ nodes: [toNode(check)], edges: [], marks: null, palette: {} }))

    expect(result.current.hasStart).toBe(false)
    expect(result.current.targets).toEqual([])
  })
})
