import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useScheduleRuns } from './useScheduleRuns.js'

function mockRuns(runs) {
  return { ok: true, status: 200, json: async () => ({ runs }) }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useScheduleRuns', () => {
  it('loads the runs of the schedule', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockRuns([{ id: 'c1', excerpt: '3 failed' }]))

    const { result } = renderHook(() => useScheduleRuns('tok', 4, { reloadKey: 'a', onLogout: vi.fn() }))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.runs).toEqual([{ id: 'c1', excerpt: '3 failed' }])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toContain('/api/schedules/4/runs')
  })

  it('loads them again when the reload key changes', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockRuns([]))
      .mockResolvedValueOnce(mockRuns([{ id: 'c2', excerpt: null }]))

    const { result, rerender } = renderHook(
      ({ reloadKey }) => useScheduleRuns('tok', 4, { reloadKey, onLogout: vi.fn() }),
      {
        initialProps: { reloadKey: 'a' },
      }
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    rerender({ reloadKey: 'b' })

    await waitFor(() => expect(result.current.runs).toEqual([{ id: 'c2', excerpt: null }]))
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('logs out on a 401 and shows the error of any other failure', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })
    renderHook(() => useScheduleRuns('tok', 4, { reloadKey: 'a', onLogout }))
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    const { result } = renderHook(() => useScheduleRuns('tok', 5, { reloadKey: 'a', onLogout: vi.fn() }))
    await waitFor(() => expect(result.current.error).toBe('Failed to load the runs'))
    expect(result.current.loading).toBe(false)
  })

  it('does not fetch without a token', () => {
    global.fetch = vi.fn()

    renderHook(() => useScheduleRuns(null, 4, { reloadKey: 'a', onLogout: vi.fn() }))

    expect(global.fetch).not.toHaveBeenCalled()
  })
})
