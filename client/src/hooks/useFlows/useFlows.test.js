import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlows } from './useFlows.js'

const FLOWS_URL_RE = /\/api\/flows$/

describe('useFlows', () => {
  it('loads the flows of the user', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ flows: [{ id: 3 }] }) })

    const { result } = renderHook(() => useFlows('tok', onLogout))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.flows).toEqual([{ id: 3 }])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })

  it('says why the flows could not be loaded, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Failed.' }) })

    const { result, unmount } = renderHook(() => useFlows('tok', onLogout))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current).toEqual({ flows: [], loading: false, error: 'Failed.' })
    expect(onLogout).not.toHaveBeenCalled()

    unmount()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    renderHook(() => useFlows('tok', onLogout))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
