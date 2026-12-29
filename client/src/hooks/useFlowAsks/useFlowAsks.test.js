import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowAsks } from './useFlowAsks.js'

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
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flow-asks$/)
  })

  it('checks again every minute, so a new question shows up without reloading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ asks: [] }) })
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ asks: [{ id: 6 }] }) })

    const { result } = renderHook(() => useFlowAsks('tok', vi.fn()))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    await act(() => vi.advanceTimersByTimeAsync(60_000))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toMatch(/\/api\/flow-asks$/)
    expect(result.current.asks).toEqual([{ id: 6 }])
  })
})
