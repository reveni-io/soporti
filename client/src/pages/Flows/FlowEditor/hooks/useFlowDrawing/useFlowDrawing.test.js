import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFlowDrawing } from './useFlowDrawing.js'

describe('useFlowDrawing', () => {
  it('adds a block after the dot a line was dropped from and links it', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start], lines: [] }))

    act(() => result.current.setPalette({ from: 'a', port: 'out' }))
    act(() => result.current.add('slack_message'))

    expect(result.current.startType).toBe('zendesk_tickets')

    const [, added] = result.current.graph.blocks

    expect(added.type).toBe('slack_message')
    expect(result.current.selected).toEqual(added)
    expect(result.current.graph.lines).toEqual([{ from: 'a', port: 'out', to: added.id, max: null }])
    expect(result.current.palette).toBeNull()
  })

  it('drops the way out after the tries when the line that goes back is deleted on the canvas', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'no', to: 'b', max: 2 },
      { from: 'c', port: 'spent', to: 'd', max: null },
    ]
    const otherSlack = { ...slack, id: 'd' }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check, otherSlack], lines }))

    const back = result.current.edges.find(edge => edge.data.line.max)

    act(() => result.current.changeEdges([{ type: 'remove', id: back.id }]))

    expect(result.current.graph.lines).toEqual(lines.slice(0, 2))
    expect(result.current.canUndo).toBe(true)
  })

  it('undoes each drag of the same block on its own', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.changeNodes([{ type: 'position', id: 'b', position: { x: 400, y: 200 }, dragging: true }]))
    act(() => result.current.changeNodes([{ type: 'position', id: 'b', position: { x: 420, y: 220 }, dragging: true }]))
    act(() => result.current.changeNodes([{ type: 'position', id: 'b', dragging: false }]))
    act(() => result.current.changeNodes([{ type: 'position', id: 'b', position: { x: 600, y: 300 }, dragging: true }]))
    act(() => result.current.changeNodes([{ type: 'position', id: 'b', dragging: false }]))

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 600, y: 300 })

    act(() => result.current.undo())

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 420, y: 220 })

    act(() => result.current.undo())

    expect(result.current.graph.blocks).toEqual([start, slack])
    expect(result.current.canUndo).toBe(false)
  })

  it('undoes each arrow key move of a block on its own', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => {
      result.current.changeNodes([{ type: 'position', id: 'b', position: { x: 365, y: 200 }, dragging: false }])
    })
    act(() => {
      result.current.changeNodes([{ type: 'position', id: 'b', position: { x: 370, y: 200 }, dragging: false }])
    })

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 370, y: 200 })

    act(() => result.current.undo())

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 365, y: 200 })

    act(() => result.current.undo())

    expect(result.current.graph.blocks).toEqual([start, slack])
    expect(result.current.canUndo).toBe(false)
  })

  it('undoes a block deleted on the canvas, with its lines, in one step', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }
    const lines = [{ from: 'a', port: 'out', to: 'b', max: null }]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines }))

    const [edge] = result.current.edges

    act(() => {
      result.current.changeNodes([{ type: 'remove', id: 'b' }])
      result.current.changeEdges([{ type: 'remove', id: edge.id }])
    })

    expect(result.current.graph).toEqual({ blocks: [start], lines: [] })

    act(() => result.current.undo())

    expect(result.current.graph).toEqual({ blocks: [start, slack], lines })
    expect(result.current.canUndo).toBe(false)
  })

  it('leaves nothing to undo when the tries picked are the ones the line back already has', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'no', to: 'b', max: 2 },
    ]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check], lines }))

    act(() => result.current.setTries('c', 2))

    expect(result.current.canUndo).toBe(false)

    act(() => result.current.setTries('c', 3))

    expect(result.current.graph.lines[2]).toEqual({ ...lines[2], max: 3 })
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.undo())

    expect(result.current.graph.lines).toEqual(lines)
    expect(result.current.canUndo).toBe(false)
  })

  it('drops a line back when the line it closed a loop with is deleted', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'no', to: 'b', max: 2 },
    ]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check], lines }))

    act(() => result.current.removeLine(result.current.graph.lines[1]))

    expect(result.current.graph.lines).toEqual(lines.slice(0, 1))
  })

  it('changes, links and removes blocks, and undoes the last change', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.connect({ source: 'a', sourceHandle: 'out', target: 'b' }))
    act(() => result.current.changeBlock({ ...slack, title: 'Ping support' }))

    expect(result.current.graph.blocks[1].title).toBe('Ping support')
    expect(result.current.graph.lines).toHaveLength(1)

    act(() => result.current.removeBlock('b'))

    expect(result.current.graph).toEqual({ blocks: [start], lines: [] })

    act(() => result.current.undo())

    expect(result.current.graph.blocks.map(block => block.title)).toEqual(['New tickets', 'Ping support'])
    expect(result.current.graph.lines).toHaveLength(1)
    expect(result.current.canUndo).toBe(true)
  })

  it('closes the palette opened from a block when that block is deleted', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.setPalette({ from: 'b', port: 'out' }))
    act(() => result.current.removeBlock('b'))

    expect(result.current.palette).toBeNull()

    act(() => result.current.add('agent'))

    expect(result.current.graph.blocks.map(block => block.type)).toEqual(['zendesk_tickets', 'agent'])
    expect(result.current.graph.lines).toEqual([])
  })

  it('closes the palette opened from a block when that block is deleted on the canvas', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.setPalette({ from: 'b', port: 'out' }))
    act(() => result.current.changeNodes([{ type: 'remove', id: 'b' }]))

    expect(result.current.palette).toBeNull()

    act(() => result.current.add('agent'))

    expect(result.current.graph.blocks.map(block => block.type)).toEqual(['zendesk_tickets', 'agent'])
    expect(result.current.graph.lines).toEqual([])
  })

  it('keeps the palette closed when the deleted block comes back with Undo', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.setPalette({ from: 'b', port: 'out' }))
    act(() => result.current.removeBlock('b'))
    act(() => result.current.undo())

    expect(result.current.graph.blocks.map(block => block.id)).toEqual(['a', 'b'])
    expect(result.current.palette).toBeNull()
  })

  it('keeps the palette closed when a block deleted on the canvas comes back with Undo', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.setPalette({ from: 'b', port: 'out' }))
    act(() => result.current.changeNodes([{ type: 'remove', id: 'b' }]))
    act(() => result.current.undo())

    expect(result.current.graph.blocks.map(block => block.id)).toEqual(['a', 'b'])
    expect(result.current.palette).toBeNull()
  })

  it('keeps the palette opened to add a block open when a block is deleted', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    act(() => result.current.setPalette({}))
    act(() => result.current.changeNodes([{ type: 'remove', id: 'b' }]))

    expect(result.current.palette).toEqual({})
  })

  it('undoes typing in a block on its own after another block was picked in between', () => {
    const agent = { id: 'a', type: 'agent', title: 'Triage', ref: 'triage', x: 48, y: 200, values: {} }
    const slack = { id: 'b', type: 'slack_message', title: 'Tell the team', ref: 'slack', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [agent, slack], lines: [] }))

    act(() => result.current.changeBlock({ ...agent, title: 'Triage tickets' }))
    act(() => result.current.changeNodes([{ type: 'select', id: 'b', selected: true }]))
    act(() => result.current.changeNodes([{ type: 'select', id: 'a', selected: true }]))
    act(() => result.current.changeBlock({ ...agent, title: 'Triage urgent tickets' }))
    act(() => result.current.undo())

    expect(result.current.graph.blocks[0].title).toBe('Triage tickets')
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.undo())

    expect(result.current.graph.blocks[0].title).toBe('Triage')
    expect(result.current.canUndo).toBe(false)
  })
})
