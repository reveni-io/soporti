import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFlowDrawing } from './useFlowDrawing.js'

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
const SLACK = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

describe('useFlowDrawing', () => {
  it('adds a block after the dot a line was dropped from and links it', () => {
    const { result } = renderHook(() => useFlowDrawing({ blocks: [START], lines: [] }))

    act(() => result.current.setPalette({ from: 'a', port: 'out' }))
    act(() => result.current.add('slack_message'))

    const [, added] = result.current.graph.blocks
    expect(added.type).toBe('slack_message')
    expect(result.current.selected).toEqual(added)
    expect(result.current.graph.lines).toEqual([{ from: 'a', port: 'out', to: added.id, max: null }])
    expect(result.current.palette).toBeNull()
  })

  it('changes, links and removes blocks, and undoes the last change', () => {
    const { result } = renderHook(() => useFlowDrawing({ blocks: [START, SLACK], lines: [] }))

    act(() => result.current.connect({ source: 'a', sourceHandle: 'out', target: 'b' }))
    act(() => result.current.changeBlock({ ...SLACK, title: 'Ping support' }))
    expect(result.current.graph.blocks[1].title).toBe('Ping support')
    expect(result.current.graph.lines).toHaveLength(1)

    act(() => result.current.removeBlock('b'))
    expect(result.current.graph).toEqual({ blocks: [START], lines: [] })

    act(() => result.current.undo())
    expect(result.current.graph.blocks.map(block => block.title)).toEqual(['New tickets', 'Ping support'])
    expect(result.current.graph.lines).toHaveLength(1)
    expect(result.current.canUndo).toBe(true)
  })
})
