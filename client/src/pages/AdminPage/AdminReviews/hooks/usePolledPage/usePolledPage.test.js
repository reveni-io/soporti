import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePolledPage } from './usePolledPage.js'

const POLL_INTERVAL_MS = 5000
const CLOCK_AHEAD_MS = 60_000

function advance(ms) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-02T09:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('usePolledPage', () => {
  it('polls while the page is live, with the time of the server, and stops once it is not', async () => {
    const screens = [{ live: true }, { live: false }]
    const fetchScreen = vi.fn(async () => ({ ...(screens.shift() ?? { live: false }), clockOffsetMs: CLOCK_AHEAD_MS }))

    const { result } = renderHook(() =>
      usePolledPage(fetchScreen, { token: 'tok', onLogout: vi.fn(), isLive: screen => screen.live })
    )

    await advance(0)

    expect(result.current.isLive).toBe(true)
    expect(result.current.now.toISOString()).toBe('2027-01-02T09:01:00.000Z')

    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS * 2)

    expect(result.current.isLive).toBe(false)
    expect(fetchScreen).toHaveBeenCalledTimes(2)
    expect(fetchScreen).toHaveBeenCalledWith('tok')
  })

  it('tries the first load again after it failed', async () => {
    const fetchScreen = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to load the pull request'))
      .mockResolvedValue({ live: false, clockOffsetMs: 0 })

    const { result } = renderHook(() =>
      usePolledPage(fetchScreen, { token: 'tok', onLogout: vi.fn(), isLive: screen => screen.live })
    )

    await advance(0)

    expect(result.current.data).toBeNull()
    expect(result.current.error).toBe('Failed to load the pull request')

    await advance(POLL_INTERVAL_MS)

    expect(result.current.data).toEqual({ live: false, clockOffsetMs: 0 })
    expect(fetchScreen).toHaveBeenCalledTimes(2)
    expect(fetchScreen).toHaveBeenNthCalledWith(2, 'tok')
  })
})
