import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlows } from './useFlows.js'

const FLOWS_URL_RE = /\/api\/flows$/

describe('useFlows', () => {
  it('loads the flows of the user', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ flows: [{ id: 3 }] }) })

    const { result } = renderHook(() => useFlows('tok', vi.fn()))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.flows).toEqual([{ id: 3 }])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
