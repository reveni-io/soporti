import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowAsks } from './useFlowAsks.js'

const ASKS_URL = '/api/flow-asks'

const POLL_INTERVAL_MS = 60_000

const AUTHED = { headers: { Authorization: 'Bearer tok' } }

afterEach(() => {
  vi.useRealTimers()
})

describe('useFlowAsks', () => {
  it('loads what the flows are waiting for', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ asks: [{ id: 5 }] }) })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowAsks('tok', onLogout))

    expect(result.current.asks).toEqual([])
    await waitFor(() => expect(result.current.asks).toEqual([{ id: 5 }]))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(ASKS_URL)
    expect(global.fetch.mock.calls[0][1]).toMatchObject(AUTHED)
    expect(onLogout).not.toHaveBeenCalled()
  })

  it('checks again every minute, so a new question shows up without reloading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ asks: [] }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ asks: [{ id: 6 }] }) })

    const { result } = renderHook(() => useFlowAsks('tok', vi.fn()))

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toBe(ASKS_URL)
    expect(global.fetch.mock.calls[1][1]).toMatchObject(AUTHED)
    expect(result.current.asks).toEqual([{ id: 6 }])
  })
})
