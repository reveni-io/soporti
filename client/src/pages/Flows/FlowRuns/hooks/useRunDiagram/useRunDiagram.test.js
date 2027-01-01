import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRunDiagram } from './useRunDiagram.js'

describe('useRunDiagram', () => {
  it('draws the flow with the blocks and lines the run went through', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 0, y: 0, values: {} }
    const note = { id: 'n', type: 'zendesk_note', title: 'Leave a note', ref: 'note', x: 280, y: 0, values: {} }
    const graph = { blocks: [start, note], lines: [{ from: 'a', port: 'out', to: 'n', max: null }] }
    const marks = { blocks: { a: 'done', n: 'waiting' }, ports: new Set(['a:out']) }

    const { result } = renderHook(() => useRunDiagram({ graph, marks }))

    expect(result.current.nodes.map(node => node.data.mark)).toEqual(['done', 'waiting'])
    expect(result.current.edges.map(edge => edge.animated)).toEqual([true])
  })
})
