import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { FLOW_RUNS_POLL_MS } from '../../../../../constants.js'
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

  it('keeps checking while a run waits for an answer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: 'waiting' }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: 'done' }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.runs).toEqual([{ id: 1, status: 'waiting' }]))

    await act(() => vi.advanceTimersByTimeAsync(FLOW_RUNS_POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(RUNS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
