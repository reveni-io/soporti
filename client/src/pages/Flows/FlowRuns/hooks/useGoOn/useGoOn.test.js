import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useGoOn } from './useGoOn.js'

const FLOW = { id: 3, graph: { blocks: [{ id: 's', type: 'slack_message', title: 'Slack message' }] } }
const FAILED = { id: 9, status: 'failed', steps: [{ blockId: 's', error: 'Slack said not_in_channel.' }] }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useGoOn', () => {
  it('finds the block a run failed at, and none for a run that did not fail there', () => {
    const { result, rerender } = renderHook(({ run }) => useGoOn({ flow: FLOW, run, token: 'tok' }), {
      initialProps: { run: FAILED },
    })

    expect(result.current.block).toEqual(FLOW.graph.blocks[0])
    expect(result.current.failed).toEqual(FAILED.steps[0])

    rerender({ run: { ...FAILED, status: 'done' } })
    expect(result.current.block).toBeNull()

    rerender({ run: { ...FAILED, steps: [{ blockId: 'gone', error: 'Failed.' }] } })
    expect(result.current.block).toBeNull()

    rerender({ run: { ...FAILED, steps: [...FAILED.steps, { blockId: 'b', port: 'out', values: {} }] } })
    expect(result.current.failed).toEqual(FAILED.steps[0])
  })

  it('can go on again after a run it started fails once more', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 10, status: 'running' } }, 202))
    const onStarted = vi.fn()
    const { result } = renderHook(() => useGoOn({ flow: FLOW, run: FAILED, token: 'tok', onStarted }))

    await act(() => result.current.goOn())

    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(onStarted).toHaveBeenCalledWith({ id: 10, status: 'running' })
    expect(result.current.isStarting).toBe(false)
    expect(result.current.error).toBeNull()
  })
})
