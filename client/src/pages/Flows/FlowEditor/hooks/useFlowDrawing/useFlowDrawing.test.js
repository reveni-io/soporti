import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFlowDrawing } from './useFlowDrawing.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

describe('useFlowDrawing', () => {
  it('adds a block after the dot a line was dropped from and links it', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start], lines: [] }))

    await act(() => result.current.setPalette({ from: 'a', port: FLOW_OUT_PORT }))
    await act(() => result.current.handleAdd(FLOW_SLACK_MESSAGE_BLOCK))

    expect(result.current.startType).toBe(FLOW_ZENDESK_TICKETS_BLOCK)

    const [, added] = result.current.graph.blocks

    expect(added.type).toBe(FLOW_SLACK_MESSAGE_BLOCK)
    expect(result.current.selected).toEqual(added)
    expect(result.current.graph.lines).toEqual([{ from: 'a', port: FLOW_OUT_PORT, to: added.id, max: null }])
    expect(result.current.palette).toBeNull()
  })

  it('drops the way out after the tries when the line that goes back is deleted on the canvas', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'c', port: FLOW_SPENT_PORT, to: 'd', max: null },
    ]
    const otherSlack = { ...slack, id: 'd' }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check, otherSlack], lines }))

    const back = result.current.edges.find(edge => edge.data.line.max)

    await act(() => result.current.handleEdgesChange([{ type: 'remove', id: back.id }]))

    expect(result.current.graph.lines).toEqual(lines.slice(0, 2))
    expect(result.current.canUndo).toBe(true)
  })

  it('closes the palette opened from the way out after the tries once the line back is removed', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const back = { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 }
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      back,
    ]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, agent, check], lines }))

    await act(() => result.current.setPalette({ from: 'c', port: FLOW_SPENT_PORT }))

    expect(result.current.palette).toEqual({ from: 'c', port: FLOW_SPENT_PORT })

    await act(() => result.current.handleLineRemove(back))

    expect(result.current.palette).toBeNull()

    await act(() => result.current.handleAdd(FLOW_SLACK_MESSAGE_BLOCK))

    expect(result.current.graph.lines).toEqual(lines.slice(0, 2))
  })

  it('never keeps a way out after the tries drawn from a block with no line back', async () => {
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [{ from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null }]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [agent, check], lines }))

    await act(() => result.current.handleConnect({ source: 'c', sourceHandle: FLOW_SPENT_PORT, target: 'b' }))

    expect(result.current.graph.lines).toEqual(lines)
  })

  it('gives a new block an id no block had while the editor was open', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 328, y: 200, values: {} }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, agent], lines: [] }))

    await act(() => result.current.handleBlockRemove('b'))
    await act(() => result.current.handleAdd(FLOW_AGENT_BLOCK))
    await act(() => result.current.handleUndo())
    await act(() => result.current.handleAdd(FLOW_SLACK_MESSAGE_BLOCK))

    expect(result.current.graph.blocks.map(block => block.id)).toEqual(['a', 'b3'])
  })

  it('undoes each drag of the same block on its own', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => {
      return result.current.handleNodesChange([
        { type: 'position', id: 'b', position: { x: 400, y: 200 }, dragging: true },
      ])
    })
    await act(() => {
      return result.current.handleNodesChange([
        { type: 'position', id: 'b', position: { x: 420, y: 220 }, dragging: true },
      ])
    })
    await act(() => result.current.handleNodesChange([{ type: 'position', id: 'b', dragging: false }]))
    await act(() => {
      return result.current.handleNodesChange([
        { type: 'position', id: 'b', position: { x: 600, y: 300 }, dragging: true },
      ])
    })
    await act(() => result.current.handleNodesChange([{ type: 'position', id: 'b', dragging: false }]))

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 600, y: 300 })

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 420, y: 220 })

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks).toEqual([start, slack])
    expect(result.current.canUndo).toBe(false)
  })

  it('undoes each arrow key move of a block on its own', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => {
      result.current.handleNodesChange([{ type: 'position', id: 'b', position: { x: 365, y: 200 }, dragging: false }])
    })
    await act(() => {
      result.current.handleNodesChange([{ type: 'position', id: 'b', position: { x: 370, y: 200 }, dragging: false }])
    })

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 370, y: 200 })

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks[1]).toMatchObject({ x: 365, y: 200 })

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks).toEqual([start, slack])
    expect(result.current.canUndo).toBe(false)
  })

  it('undoes a block deleted on the canvas, with its lines, in one step', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }
    const lines = [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines }))

    const [edge] = result.current.edges

    await act(() => {
      result.current.handleNodesChange([{ type: 'remove', id: 'b' }])
      result.current.handleEdgesChange([{ type: 'remove', id: edge.id }])
    })

    expect(result.current.graph).toEqual({ blocks: [start], lines: [] })

    await act(() => result.current.handleUndo())

    expect(result.current.graph).toEqual({ blocks: [start, slack], lines })
    expect(result.current.canUndo).toBe(false)
  })

  it('leaves nothing to undo when the tries picked are the ones the line back already has', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check], lines }))

    await act(() => result.current.handleTriesChange('c', 2))

    expect(result.current.canUndo).toBe(false)

    await act(() => result.current.handleTriesChange('c', 3))

    expect(result.current.graph.lines[2]).toEqual({ ...lines[2], max: 3 })
    expect(result.current.canUndo).toBe(true)

    await act(() => result.current.handleUndo())

    expect(result.current.graph.lines).toEqual(lines)
    expect(result.current.canUndo).toBe(false)
  })

  it('drops a line back when the line it closed a loop with is deleted', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }
    const check = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack, check], lines }))

    await act(() => result.current.handleLineRemove(result.current.graph.lines[1]))

    expect(result.current.graph.lines).toEqual(lines.slice(0, 1))
  })

  it('changes, links and removes blocks, and undoes the last change', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.handleConnect({ source: 'a', sourceHandle: FLOW_OUT_PORT, target: 'b' }))
    await act(() => result.current.handleBlockChange({ ...slack, title: 'Ping support' }))

    expect(result.current.graph.blocks[1].title).toBe('Ping support')
    expect(result.current.graph.lines).toHaveLength(1)

    await act(() => result.current.handleBlockRemove('b'))

    expect(result.current.graph).toEqual({ blocks: [start], lines: [] })

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks.map(block => block.title)).toEqual(['New tickets', 'Ping support'])
    expect(result.current.graph.lines).toHaveLength(1)
    expect(result.current.canUndo).toBe(true)
  })

  it('closes the palette opened from a block when that block is deleted', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.setPalette({ from: 'b', port: FLOW_OUT_PORT }))
    await act(() => result.current.handleBlockRemove('b'))

    expect(result.current.palette).toBeNull()

    await act(() => result.current.handleAdd(FLOW_AGENT_BLOCK))

    expect(result.current.graph.blocks.map(block => block.type)).toEqual([FLOW_ZENDESK_TICKETS_BLOCK, FLOW_AGENT_BLOCK])
    expect(result.current.graph.lines).toEqual([])
  })

  it('closes the palette opened from a block when that block is deleted on the canvas', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.setPalette({ from: 'b', port: FLOW_OUT_PORT }))
    await act(() => result.current.handleNodesChange([{ type: 'remove', id: 'b' }]))

    expect(result.current.palette).toBeNull()

    await act(() => result.current.handleAdd(FLOW_AGENT_BLOCK))

    expect(result.current.graph.blocks.map(block => block.type)).toEqual([FLOW_ZENDESK_TICKETS_BLOCK, FLOW_AGENT_BLOCK])
    expect(result.current.graph.lines).toEqual([])
  })

  it('keeps the palette closed when the deleted block comes back with Undo', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.setPalette({ from: 'b', port: FLOW_OUT_PORT }))
    await act(() => result.current.handleBlockRemove('b'))
    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks.map(block => block.id)).toEqual(['a', 'b'])
    expect(result.current.palette).toBeNull()
  })

  it('keeps the palette closed when a block deleted on the canvas comes back with Undo', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.setPalette({ from: 'b', port: FLOW_OUT_PORT }))
    await act(() => result.current.handleNodesChange([{ type: 'remove', id: 'b' }]))
    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks.map(block => block.id)).toEqual(['a', 'b'])
    expect(result.current.palette).toBeNull()
  })

  it('keeps the palette opened to add a block open when a block is deleted', async () => {
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [start, slack], lines: [] }))

    await act(() => result.current.setPalette({}))
    await act(() => result.current.handleNodesChange([{ type: 'remove', id: 'b' }]))

    expect(result.current.palette).toEqual({})
  })

  it('undoes typing in a block on its own after another block was picked in between', async () => {
    const agent = { id: 'a', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 48, y: 200, values: {} }
    const slack = {
      id: 'b',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'slack',
      x: 328,
      y: 200,
      values: {},
    }

    const { result } = renderHook(() => useFlowDrawing({ blocks: [agent, slack], lines: [] }))

    await act(() => result.current.handleBlockChange({ ...agent, title: 'Triage tickets' }))
    await act(() => result.current.handleNodesChange([{ type: 'select', id: 'b', selected: true }]))
    await act(() => result.current.handleNodesChange([{ type: 'select', id: 'a', selected: true }]))
    await act(() => result.current.handleBlockChange({ ...agent, title: 'Triage urgent tickets' }))
    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks[0].title).toBe('Triage tickets')
    expect(result.current.canUndo).toBe(true)

    await act(() => result.current.handleUndo())

    expect(result.current.graph.blocks[0].title).toBe('Triage')
    expect(result.current.canUndo).toBe(false)
  })
})
