import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createElement } from 'react'
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider, useAuth } from '../../../../context/AuthContext.jsx'
import { useImpersonation } from './useImpersonation.js'

const GRACE = { id: 12, email: 'grace@x.io', name: 'Grace', role: 'user' }

function wrapper({ children }) {
  return createElement(AuthProvider, null, createElement(MemoryRouter, null, children))
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('useImpersonation', () => {
  it('opens the chosen user and switches the session to them', async () => {
    localStorage.setItem('auth_token', 'admin-token')
    localStorage.setItem('auth_user', JSON.stringify({ email: 'ada@x.io', name: 'Ada', role: 'admin' }))
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ token: 'impersonation-token', user: { email: 'grace@x.io', name: 'Grace', role: 'user' } }),
    })
    const { result } = renderHook(() => ({ impersonation: useImpersonation('admin-token'), auth: useAuth() }), {
      wrapper,
    })

    act(() => result.current.impersonation.choose(GRACE))
    expect(result.current.impersonation.candidate).toEqual(GRACE)

    await act(() => result.current.impersonation.confirm())

    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ userId: 12 })
    expect(result.current.auth.token).toBe('impersonation-token')
    expect(result.current.auth.impersonator).toEqual({ email: 'ada@x.io', name: 'Ada', role: 'admin' })
    expect(result.current.impersonation.error).toBeNull()
  })

  it('logs the admin out when their own session expired', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })
    const { result } = renderHook(() => useImpersonation('expired', onLogout), { wrapper })

    act(() => result.current.choose(GRACE))
    await act(() => result.current.confirm())

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })

  it('forgets the chosen user and the last error on cancel', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Boom.' }) })
    const { result } = renderHook(() => useImpersonation('admin-token'), { wrapper })

    act(() => result.current.choose(GRACE))
    await act(() => result.current.confirm())
    expect(result.current.error).toBe('Boom.')

    act(() => result.current.cancel())

    expect(result.current.candidate).toBeNull()
    expect(result.current.error).toBeNull()
  })
})
