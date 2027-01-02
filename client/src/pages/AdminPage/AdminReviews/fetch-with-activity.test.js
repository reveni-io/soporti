import { describe, it, expect, vi, beforeEach } from 'vitest'
import { idleReviewActivityFixture } from './__fixtures__/review-activity.js'
import { fetchWithActivity } from './fetch-with-activity.js'

const CLOCK_AHEAD_MS = 90_000
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const CLOCK_TOLERANCE_MS = 1000

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('fetchWithActivity', () => {
  it('loads what runs with the token beside the main resource and measures how far the server clock is', async () => {
    const serverNow = new Date(Date.now() + CLOCK_AHEAD_MS).toISOString()

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ now: serverNow, ...idleReviewActivityFixture }),
    })

    const fetchMain = vi.fn().mockResolvedValue({ id: 40 })

    const screen = await fetchWithActivity('tok', fetchMain)

    expect(screen.main).toEqual({ id: 40 })
    expect(screen.activity).toEqual({ now: serverNow, ...idleReviewActivityFixture })
    expect(Math.abs(screen.clockOffsetMs - CLOCK_AHEAD_MS)).toBeLessThan(CLOCK_TOLERANCE_MS)
    expect(fetchMain).toHaveBeenCalledTimes(1)
    expect(fetchMain).toHaveBeenLastCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toContain(ACTIVITY_PATH)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('fails when the main resource fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ now: '2027-01-01T12:00:00Z', ...idleReviewActivityFixture }),
    })

    await expect(fetchWithActivity('tok', () => Promise.reject(new Error('Database is down.')))).rejects.toThrow(
      'Database is down.'
    )
  })
})
