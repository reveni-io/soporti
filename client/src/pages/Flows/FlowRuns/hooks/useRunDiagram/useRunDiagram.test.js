import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRunDiagram } from './useRunDiagram.js'

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 0, y: 0, values: {} }
const NOTE = { id: 'n', type: 'zendesk_note', title: 'Leave a note', ref: 'note', x: 280, y: 0, values: {} }
const GRAPH = { blocks: [START, NOTE], lines: [{ from: 'a', port: 'out', to: 'n', max: null }] }
const MARKS = { blocks: { a: 'done', n: 'waiting' }, ports: new Set(['a:out']) }

describe('useRunDiagram', () => {
  it('draws the flow with the blocks and lines the run went through', () => {
    const { result } = renderHook(() => useRunDiagram({ graph: GRAPH, marks: MARKS }))

    expect(result.current.nodes.map(node => node.data.mark)).toEqual(['done', 'waiting'])
    expect(result.current.edges.map(edge => edge.animated)).toEqual([true])
  })
})
