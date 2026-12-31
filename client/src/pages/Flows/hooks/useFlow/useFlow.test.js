import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlow } from './useFlow.js'

const FIRST_FLOW_URL_RE = /\/api\/flows\/3$/
const SECOND_FLOW_URL_RE = /\/api\/flows\/4$/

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
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(FIRST_FLOW_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(SECOND_FLOW_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
