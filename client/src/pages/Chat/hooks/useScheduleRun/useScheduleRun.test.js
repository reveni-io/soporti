import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useScheduleRun } from './useScheduleRun.js'

const MESSAGES = [
  { role: 'user', content: 'Which payments failed?' },
  { role: 'assistant', parts: [{ type: 'text', content: '3 failed' }] },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useScheduleRun', () => {
  it('loads the question and the answer of the run', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ messages: MESSAGES }))

    const { result } = renderHook(() => useScheduleRun('tok', 4, 'run-1', vi.fn()))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.messages).toEqual(MESSAGES)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/schedules/4/runs/run-1')
  })

  it('shows the error when the answer cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 500))

    const { result } = renderHook(() => useScheduleRun('tok', 4, 'run-1', vi.fn()))

    await waitFor(() => expect(result.current.error).toBe('Failed to load the answer'))
    expect(result.current.loading).toBe(false)
    expect(result.current.messages).toEqual([])
  })

  it('logs out on a 401 instead of showing an error', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))

    const { result } = renderHook(() => useScheduleRun('tok', 4, 'run-1', onLogout))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(result.current.error).toBeNull()
  })

  it('ignores an answer that arrives after it is unmounted', async () => {
    let resolve
    global.fetch = vi.fn().mockReturnValue(new Promise(done => (resolve = done)))

    const { result, unmount } = renderHook(() => useScheduleRun('tok', 4, 'run-1', vi.fn()))
    unmount()
    resolve(respond({ messages: MESSAGES }))
    await Promise.resolve()

    expect(result.current.loading).toBe(true)
    expect(result.current.messages).toEqual([])
  })
})
