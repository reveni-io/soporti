import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { toEdge, toNode } from '../../../flow-graph.js'
import { useGraphHistory } from './useGraphHistory.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_CHANGE_KEY_PREFIX,
  FLOW_OUT_PORT,
  FLOW_SCHEDULE_BLOCK,
} from '../../../../../constants.js'

describe('useGraphHistory', () => {
  it('puts the drawing back as it was before the last change', async () => {
    const start = { id: 'b1', type: FLOW_SCHEDULE_BLOCK, title: 'Every day', ref: 'morning', x: 48, y: 200, values: {} }
    const agent = { id: 'b2', type: FLOW_AGENT_BLOCK, title: 'Look', ref: 'look', x: 328, y: 200, values: {} }
    const line = { from: 'b1', port: FLOW_OUT_PORT, to: 'b2', max: null }
    const setNodes = vi.fn()
    const setEdges = vi.fn()

    const { result, rerender } = renderHook(props => useGraphHistory({ ...props, setNodes, setEdges }), {
      initialProps: { nodes: [toNode(start)], edges: [] },
    })

    expect(result.current.canUndo).toBe(false)

    await act(() => result.current.remember())

    rerender({ nodes: [toNode(start), toNode(agent)], edges: [toEdge(line)] })

    await act(() => result.current.remember())

    rerender({ nodes: [toNode(start), toNode({ ...agent, title: 'Look again' })], edges: [toEdge(line)] })

    await act(() => result.current.handleUndo())

    expect(setNodes).toHaveBeenCalledTimes(1)
    expect(setNodes).toHaveBeenLastCalledWith([toNode(start), toNode(agent)])
    expect(setEdges).toHaveBeenCalledTimes(1)
    expect(setEdges).toHaveBeenLastCalledWith([toEdge(line)])
    expect(result.current.canUndo).toBe(true)

    await act(() => result.current.handleUndo())

    expect(setNodes).toHaveBeenCalledTimes(2)
    expect(setNodes).toHaveBeenLastCalledWith([toNode(start)])
    expect(setEdges).toHaveBeenCalledTimes(2)
    expect(setEdges).toHaveBeenLastCalledWith([])
    expect(result.current.canUndo).toBe(false)

    await act(() => result.current.handleUndo())

    expect(setNodes).toHaveBeenCalledTimes(2)
    expect(setNodes).toHaveBeenLastCalledWith([toNode(start)])
    expect(setEdges).toHaveBeenCalledTimes(2)
    expect(setEdges).toHaveBeenLastCalledWith([])
  })

  it('takes several changes of the same kind in a row as one', async () => {
    const start = { id: 'b1', type: FLOW_SCHEDULE_BLOCK, title: 'Every day', ref: 'morning', x: 48, y: 200, values: {} }
    const setNodes = vi.fn()

    const { result } = renderHook(() => {
      return useGraphHistory({ nodes: [toNode(start)], edges: [], setNodes, setEdges: vi.fn() })
    })

    await act(() => result.current.remember(`${FLOW_CHANGE_KEY_PREFIX}b1`))
    await act(() => result.current.remember(`${FLOW_CHANGE_KEY_PREFIX}b1`))
    await act(() => result.current.handleUndo())

    expect(result.current.canUndo).toBe(false)
    expect(setNodes).toHaveBeenCalledTimes(1)
    expect(setNodes).toHaveBeenCalledWith([toNode(start)])
  })

  it('takes one gesture that changes blocks and lines as one step, and two gestures as two', async () => {
    const start = { id: 'b1', type: FLOW_SCHEDULE_BLOCK, title: 'Every day', ref: 'morning', x: 48, y: 200, values: {} }
    const agent = { id: 'b2', type: FLOW_AGENT_BLOCK, title: 'Look', ref: 'look', x: 328, y: 200, values: {} }
    const line = { from: 'b1', port: FLOW_OUT_PORT, to: 'b2', max: null }
    const setNodes = vi.fn()
    const setEdges = vi.fn()

    const { result, rerender } = renderHook(props => useGraphHistory({ ...props, setNodes, setEdges }), {
      initialProps: { nodes: [toNode(start), toNode(agent)], edges: [toEdge(line)] },
    })

    await act(() => {
      result.current.remember()
      result.current.remember()
    })

    rerender({ nodes: [toNode(start)], edges: [] })

    await act(() => result.current.remember())

    rerender({ nodes: [toNode({ ...start, title: 'Every hour' })], edges: [] })

    await act(() => result.current.handleUndo())

    expect(setNodes).toHaveBeenCalledTimes(1)
    expect(setNodes).toHaveBeenLastCalledWith([toNode(start)])
    expect(setEdges).toHaveBeenCalledTimes(1)
    expect(setEdges).toHaveBeenLastCalledWith([])
    expect(result.current.canUndo).toBe(true)

    await act(() => result.current.handleUndo())

    expect(result.current.canUndo).toBe(false)
    expect(setNodes).toHaveBeenCalledTimes(2)
    expect(setNodes).toHaveBeenLastCalledWith([toNode(start), toNode(agent)])
    expect(setEdges).toHaveBeenCalledTimes(2)
    expect(setEdges).toHaveBeenLastCalledWith([toEdge(line)])
  })
})
