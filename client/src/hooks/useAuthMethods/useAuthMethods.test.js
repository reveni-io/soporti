import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useAuthMethods } from './useAuthMethods.js'

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useAuthMethods', () => {
  it('loads the current passkey policy each time the login screen becomes active', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ passkey: false }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ passkey: true }) })
    const { result, rerender } = renderHook(enabled => useAuthMethods(enabled), { initialProps: false })
    expect(global.fetch).not.toHaveBeenCalled()

    rerender(true)
    await waitFor(() => expect(result.current.passkey).toBe(false))
    rerender(false)
    expect(result.current).toBeNull()
    rerender(true)
    await waitFor(() => expect(result.current.passkey).toBe(true))
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('returns null while the request is in flight', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useAuthMethods())
    expect(result.current).toBeNull()
  })

  it('fetches the methods from /api/auth/methods', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ google: true, password: true }),
    })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).not.toBeNull()
    })
    expect(global.fetch.mock.calls[0][0]).toContain('/api/auth/methods')
  })

  it('returns the methods reported by the server', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ google: true, password: false, passkey: true }),
    })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: true, password: false, passkey: true, googleScopes: null })
    })
  })

  it('exposes the google scopes when the server asks for workspace access', async () => {
    const scopes = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/gmail.readonly']
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ google: true, password: true, googleScopes: scopes }),
    })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: true, password: true, passkey: false, googleScopes: scopes })
    })
  })

  it('treats an empty or malformed scope list as no workspace access', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ google: true, password: true, googleScopes: 'openid' }),
    })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: true, password: true, passkey: false, googleScopes: null })
    })
  })

  it('coerces missing fields to false', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: false, password: false, passkey: false, googleScopes: null })
    })
  })

  it('falls back to password and Google only when the response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503 })

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: true, password: true, passkey: false, googleScopes: null })
    })
  })

  it('falls back to password and Google only when the request throws', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('network'))

    const { result } = renderHook(() => useAuthMethods())

    await waitFor(() => {
      expect(result.current).toEqual({ google: true, password: true, passkey: false, googleScopes: null })
    })
  })
})
