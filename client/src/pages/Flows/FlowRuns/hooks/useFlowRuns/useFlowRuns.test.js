import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import {
  FLOW_RUNS_POLL_MS,
  FLOW_RUN_DONE,
  FLOW_RUN_RUNNING,
  FLOW_RUN_WAITING,
  FLOW_QUIET_RUNS_POLL_MS,
} from '../../../../../constants.js'
import { useFlowRuns } from './useFlowRuns.js'

const THREE_POLLS_MS = 3 * FLOW_RUNS_POLL_MS

const RUNS_URL_RE = /\/api\/flows\/3\/runs$/

const GET_OPTIONS = { method: 'GET', headers: { Authorization: 'Bearer tok' } }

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
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: FLOW_RUN_RUNNING }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: FLOW_RUN_DONE }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_RUNNING }]))

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_DONE }])
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(RUNS_URL_RE), GET_OPTIONS)

    await act(() => vi.advanceTimersByTimeAsync(THREE_POLLS_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(RUNS_URL_RE), GET_OPTIONS)
  })

  it('checks less often while runs only wait for an answer, and often again once one runs', async () => {
    vi.useFakeTimers()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: FLOW_RUN_WAITING }] }))
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: FLOW_RUN_RUNNING }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: FLOW_RUN_DONE }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_WAITING }])

    await act(() => vi.advanceTimersByTimeAsync(FLOW_QUIET_RUNS_POLL_MS - 1))

    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(1))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_RUNNING }])
    expect(global.fetch).toHaveBeenCalledTimes(2)

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_DONE }])
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls).toEqual(
      Array.from({ length: 3 }, () => {
        return [expect.stringMatching(RUNS_URL_RE), GET_OPTIONS]
      })
    )
  })

  it('keeps checking, less often, for runs that start by themselves while none is at work', async () => {
    vi.useFakeTimers()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: FLOW_RUN_DONE }] }))
      .mockResolvedValue(
        respond({
          runs: [
            { id: 2, status: FLOW_RUN_RUNNING },
            { id: 1, status: FLOW_RUN_DONE },
          ],
        })
      )

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_DONE }])

    await act(() => vi.advanceTimersByTimeAsync(FLOW_QUIET_RUNS_POLL_MS - 1))

    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(1))

    expect(result.current.runs).toEqual([
      { id: 2, status: FLOW_RUN_RUNNING },
      { id: 1, status: FLOW_RUN_DONE },
    ])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls).toEqual([
      [expect.stringMatching(RUNS_URL_RE), GET_OPTIONS],
      [expect.stringMatching(RUNS_URL_RE), GET_OPTIONS],
    ])
  })

  it('tries again soon when the runs could not be loaded', async () => {
    vi.useFakeTimers()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'Failed to load the runs.' }) })
      .mockResolvedValue(respond({ runs: [{ id: 1, status: FLOW_RUN_DONE }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(result.current.error).toBe('Failed to load the runs.')

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: FLOW_RUN_DONE }])
    expect(result.current.error).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls).toEqual(
      Array.from({ length: 2 }, () => {
        return [expect.stringMatching(RUNS_URL_RE), GET_OPTIONS]
      })
    )
  })
})
