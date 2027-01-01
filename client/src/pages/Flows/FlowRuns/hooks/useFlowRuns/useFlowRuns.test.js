import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { FLOW_RUNS_POLL_MS, FLOW_WAITING_RUNS_POLL_MS } from '../../../../../constants.js'
import { useFlowRuns } from './useFlowRuns.js'

const THREE_POLLS_MS = 3 * FLOW_RUNS_POLL_MS
const RUNS_URL_RE = /\/api\/flows\/3\/runs$/

function respond(body) {
  return { ok: true, status: 200, json: async () => body }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('useFlowRuns', () => {
  it('loads the runs of a flow and checks again while one is running', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: 'running' }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: 'done' }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.runs).toEqual([{ id: 1, status: 'running' }]))

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(RUNS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })

    await act(() => vi.advanceTimersByTimeAsync(THREE_POLLS_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(RUNS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })

  it('checks less often while runs only wait for an answer, and often again once one runs', async () => {
    vi.useFakeTimers()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: 'waiting' }] }))
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: 'running' }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: 'done' }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(result.current.runs).toEqual([{ id: 1, status: 'waiting' }])

    await act(() => vi.advanceTimersByTimeAsync(FLOW_WAITING_RUNS_POLL_MS - 1))

    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(1))

    expect(result.current.runs).toEqual([{ id: 1, status: 'running' }])
    expect(global.fetch).toHaveBeenCalledTimes(2)

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls).toEqual(
      Array.from({ length: 3 }, () => [
        expect.stringMatching(RUNS_URL_RE),
        { method: 'GET', headers: { Authorization: 'Bearer tok' } },
      ])
    )
  })

  it('tries again soon when the runs could not be loaded', async () => {
    vi.useFakeTimers()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'Failed to load the runs.' }) })
      .mockResolvedValue(respond({ runs: [{ id: 1, status: 'done' }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(result.current.error).toBe('Failed to load the runs.')

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(result.current.error).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls).toEqual(
      Array.from({ length: 2 }, () => [
        expect.stringMatching(RUNS_URL_RE),
        { method: 'GET', headers: { Authorization: 'Bearer tok' } },
      ])
    )
  })
})
