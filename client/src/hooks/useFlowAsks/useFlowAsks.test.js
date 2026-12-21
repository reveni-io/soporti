import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlowAsks } from './useFlowAsks.js'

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
})
