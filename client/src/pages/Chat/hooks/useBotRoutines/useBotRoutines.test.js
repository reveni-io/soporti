import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBotRoutines } from './useBotRoutines.js'

const ROUTINE = { id: 9, title: 'Queue review', running: false }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useBotRoutines', () => {
  it('loads the routines of the bot', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ routines: [ROUTINE] }))

    const { result } = renderHook(() => useBotRoutines('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.routines).toEqual([ROUTINE])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/routines')
  })

  it('reloads on demand', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ routines: [ROUTINE] }))
      .mockResolvedValue(respond({ routines: [] }))

    const { result } = renderHook(() => useBotRoutines('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.reload()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(result.current.routines).toEqual([])
  })

  it('polls while a routine is running and stops once it is not', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ routines: [{ ...ROUTINE, running: true }] }))
      .mockResolvedValue(respond({ routines: [ROUTINE] }))

    renderHook(() => useBotRoutines('tok', 3, vi.fn()))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_100)
    })
    expect(global.fetch).toHaveBeenCalledTimes(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000)
    })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('logs out when the routines answer 401', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()

    renderHook(() => useBotRoutines('tok', 3, onLogout))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })
})
