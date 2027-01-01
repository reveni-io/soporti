import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRetryAfterFailedLoad } from './useRetryAfterFailedLoad.js'

const INTERVAL_MS = 5000

async function advance(ms) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('useRetryAfterFailedLoad', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('tries the load again on every interval while it has failed and nothing is shown', async () => {
    const reload = vi.fn().mockResolvedValue()

    renderHook(() => useRetryAfterFailedLoad({ hasData: false, error: 'Failed.', reload, intervalMs: INTERVAL_MS }))

    await advance(INTERVAL_MS - 1)

    expect(reload).not.toHaveBeenCalled()

    await advance(1)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledWith()

    await advance(INTERVAL_MS)

    expect(reload).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenLastCalledWith()
  })

  it('stops trying once something is shown', async () => {
    const reload = vi.fn().mockResolvedValue()

    const { rerender } = renderHook(props => useRetryAfterFailedLoad(props), {
      initialProps: { hasData: false, error: 'Failed.', reload, intervalMs: INTERVAL_MS },
    })

    await advance(INTERVAL_MS)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenLastCalledWith()

    rerender({ hasData: true, error: null, reload, intervalMs: INTERVAL_MS })

    await advance(INTERVAL_MS * 3)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenLastCalledWith()
  })

  it('leaves a load that has not failed, or a failure over data still shown, to the polling', async () => {
    const reload = vi.fn().mockResolvedValue()

    renderHook(() => useRetryAfterFailedLoad({ hasData: false, error: null, reload, intervalMs: INTERVAL_MS }))
    renderHook(() => useRetryAfterFailedLoad({ hasData: true, error: 'Failed.', reload, intervalMs: INTERVAL_MS }))

    await advance(INTERVAL_MS * 3)

    expect(reload).not.toHaveBeenCalled()
  })
})
