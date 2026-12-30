import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowRuns } from './useFlowRuns.js'

const POLL_MS = 3000
const THREE_POLLS_MS = 3 * POLL_MS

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

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flows\/3\/runs$/)

    await act(() => vi.advanceTimersByTimeAsync(THREE_POLLS_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('keeps checking while a run waits for an answer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ runs: [{ id: 1, status: 'waiting' }] }))
      .mockResolvedValue(respond({ runs: [{ id: 1, status: 'done' }] }))

    const { result } = renderHook(() => useFlowRuns('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.runs).toEqual([{ id: 1, status: 'waiting' }]))

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS))

    expect(result.current.runs).toEqual([{ id: 1, status: 'done' }])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toMatch(/\/api\/flows\/3\/runs$/)
  })
})
