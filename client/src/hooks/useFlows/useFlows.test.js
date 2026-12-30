import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlows } from './useFlows.js'

describe('useFlows', () => {
  it('loads the flows of the user', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ flows: [{ id: 3 }] }) })

    const { result } = renderHook(() => useFlows('tok', vi.fn()))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.flows).toEqual([{ id: 3 }])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flows$/)
  })
})
