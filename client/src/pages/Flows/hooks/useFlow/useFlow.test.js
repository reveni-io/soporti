import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlow } from './useFlow.js'

describe('useFlow', () => {
  it('loads one flow, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ flow: { id: 3, name: 'Triage' } }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const { result } = renderHook(() => useFlow('tok', 3, onLogout))
    await waitFor(() => expect(result.current.loading).toBe(false))
    renderHook(() => useFlow('tok', 4, onLogout))

    expect(result.current.flow).toEqual({ id: 3, name: 'Triage' })
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flows\/3$/)
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })
})
