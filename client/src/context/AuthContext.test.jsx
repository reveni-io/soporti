import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext.jsx'
import { stubPasskeyBrowser, restorePasskeyBrowser } from '../__tests__/fake-passkeys.js'

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>

const DAY_SECONDS = 24 * 60 * 60

function buildAgedToken() {
  const now = Math.floor(Date.now() / 1000)
  return `header.${btoa(JSON.stringify({ iat: now - 5 * DAY_SECONDS, exp: now + 2 * DAY_SECONDS }))}.signature`
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

afterEach(restorePasskeyBrowser)

describe('AuthContext', () => {
  it('stores an ordinary session after the server verifies a passkey', async () => {
    const browser = stubPasskeyBrowser()
    browser.get.mockResolvedValue({ toJSON: () => ({ id: 'passkey' }) })
    const user = { email: 'ada@example.org', role: 'admin' }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ options: {} }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ token: 'session', user }) })
    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      expect(await result.current.loginWithPasskey()).toBe(true)
    })

    expect(result.current.user).toEqual(user)
    expect(result.current.isAuthenticated).toBe(true)
    expect(localStorage.getItem('auth_token')).toBe('session')
    expect(JSON.parse(localStorage.getItem('auth_user'))).toEqual(user)
  })

  it('leaves the user signed out and able to retry when a passkey is rejected', async () => {
    const browser = stubPasskeyBrowser()
    browser.get.mockResolvedValue({ toJSON: () => ({ id: 'passkey' }) })
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ options: {} }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Could not verify the passkey.' }) })
    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      expect(await result.current.loginWithPasskey()).toBe(false)
    })

    expect(result.current.isLoggingIn).toBe(false)
    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.error).toBe('Could not verify the passkey.')
    expect(localStorage.getItem('auth_token')).toBeNull()
  })

  it('starts unauthenticated when no token in storage', () => {
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.token).toBeNull()
  })

  it('starts authenticated when token exists in storage', () => {
    localStorage.setItem('auth_token', 'existing-token')
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.token).toBe('existing-token')
  })

  it('throws when used outside the provider', () => {
    expect(() => renderHook(() => useAuth())).toThrow(/inside <AuthProvider>/)
  })

  it('loginWithGoogle sets token and user on success', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'new-token', user: { email: 'jane@example.com', name: 'Jane', role: 'user' } }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.loginWithGoogle('google-credential')
    })

    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.token).toBe('new-token')
    expect(result.current.user).toEqual({ email: 'jane@example.com', name: 'Jane', role: 'user' })
    expect(localStorage.getItem('auth_token')).toBe('new-token')
  })

  it('loginWithGoogle posts the credential to /api/auth/google', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'tok', user: {} }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.loginWithGoogle('the-credential')
    })

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/auth/google')
    expect(JSON.parse(options.body)).toEqual({ credential: 'the-credential' })
  })

  it('loginWithGoogle sets error on failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Only @example.com accounts are allowed.' }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.loginWithGoogle('google-credential')
    })

    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.error).toBe('Only @example.com accounts are allowed.')
  })

  it('loginWithGoogle sets an error without fetching when credential is missing', async () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.loginWithGoogle(null)
    })

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.error).toMatch(/Google sign-in failed/)
  })

  it('loginWithGoogleCode posts the authorization code and stores the session', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'code-token', user: { email: 'jane@example.com', role: 'user' } }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    let ok
    await act(async () => {
      ok = await result.current.loginWithGoogleCode('the-code')
    })

    expect(ok).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/auth/google/code')
    expect(JSON.parse(options.body)).toEqual({ code: 'the-code' })
    expect(result.current.token).toBe('code-token')
    expect(localStorage.getItem('auth_token')).toBe('code-token')
  })

  it('loginWithGoogleCode surfaces the server error and stays signed out', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Only @example.com accounts are allowed.' }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    let ok
    await act(async () => {
      ok = await result.current.loginWithGoogleCode('the-code')
    })

    expect(ok).toBe(false)
    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.error).toBe('Only @example.com accounts are allowed.')
  })

  it('loginWithGoogleCode sets an error without fetching when the code is missing', async () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => useAuth(), { wrapper })

    let ok
    await act(async () => {
      ok = await result.current.loginWithGoogleCode(null)
    })

    expect(ok).toBe(false)
    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.error).toMatch(/Google sign-in failed/)
  })

  it('loginWithPassword posts email and password and stores the session', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'pw-token', user: { email: 'sam@example.com', role: 'user' } }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    let ok
    await act(async () => {
      ok = await result.current.loginWithPassword('sam@example.com', 'secret123')
    })

    expect(ok).toBe(true)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/auth/login')
    expect(JSON.parse(options.body)).toEqual({ email: 'sam@example.com', password: 'secret123' })
    expect(result.current.token).toBe('pw-token')
  })

  it('loginWithPassword surfaces the server error and returns false', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Invalid email or password.' }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    let ok
    await act(async () => {
      ok = await result.current.loginWithPassword('sam@example.com', 'wrong')
    })

    expect(ok).toBe(false)
    expect(result.current.error).toBe('Invalid email or password.')
    expect(result.current.isAuthenticated).toBe(false)
  })

  it('bootstrapAdmin posts to /api/admin/bootstrap and stores the session', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'admin-token', user: { email: 'boss@example.com', role: 'admin' } }),
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.bootstrapAdmin('boss@example.com', 'secret123', 'Boss', 'code-from-logs')
    })

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/admin/bootstrap')
    expect(JSON.parse(options.body)).toEqual({
      email: 'boss@example.com',
      password: 'secret123',
      name: 'Boss',
      setupCode: 'code-from-logs',
    })
    expect(result.current.user.role).toBe('admin')
  })

  it('shares state across two consumers under the same provider', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ token: 'shared-token', user: { email: 'jane@example.com' } }),
    })

    const { result } = renderHook(() => ({ a: useAuth(), b: useAuth() }), { wrapper })

    await act(async () => {
      await result.current.a.loginWithGoogle('cred')
    })

    expect(result.current.b.token).toBe('shared-token')
    expect(result.current.b.isAuthenticated).toBe(true)
  })

  it('sets isLoggingIn while a login is in progress', async () => {
    let resolveFetch
    global.fetch = vi.fn().mockImplementation(
      () =>
        new Promise(resolve => {
          resolveFetch = resolve
        })
    )

    const { result } = renderHook(() => useAuth(), { wrapper })

    let loginPromise
    act(() => {
      loginPromise = result.current.loginWithGoogle('google-credential')
    })

    expect(result.current.isLoggingIn).toBe(true)

    await act(async () => {
      resolveFetch({
        ok: true,
        json: async () => ({ token: 'tok', user: {} }),
      })
      await loginPromise
    })

    expect(result.current.isLoggingIn).toBe(false)
  })

  it('logout clears token and user', async () => {
    localStorage.setItem('auth_token', 'token')
    localStorage.setItem('auth_user', JSON.stringify({ email: 'jane@example.com' }))
    const { result } = renderHook(() => useAuth(), { wrapper })

    act(() => {
      result.current.logout()
    })

    expect(result.current.isAuthenticated).toBe(false)
    expect(result.current.token).toBeNull()
    expect(result.current.user).toBeNull()
    expect(localStorage.getItem('auth_token')).toBeNull()
    expect(localStorage.getItem('auth_user')).toBeNull()
  })

  it('handles network errors', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.loginWithGoogle('google-credential')
    })

    expect(result.current.error).toBe('Network error')
    expect(result.current.isAuthenticated).toBe(false)
  })

  it('renews a stored session past its half-life and keeps the user signed in', async () => {
    const agedToken = buildAgedToken()
    localStorage.setItem('auth_token', agedToken)
    localStorage.setItem('auth_user', JSON.stringify({ email: 'jane@example.com', name: 'Jane', role: 'user' }))
    const user = { email: 'jane@example.com', name: 'Jane Doe', role: 'admin' }
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ token: 'renewed', user }) })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await waitFor(() => expect(result.current.token).toBe('renewed'))
    expect(result.current.user).toEqual(user)
    expect(result.current.isAuthenticated).toBe(true)
    expect(localStorage.getItem('auth_token')).toBe('renewed')
    expect(JSON.parse(localStorage.getItem('auth_user'))).toEqual(user)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${agedToken}`)
  })

  it('signs the user out when the stored session can no longer be renewed', async () => {
    localStorage.setItem('auth_token', buildAgedToken())
    localStorage.setItem('auth_user', JSON.stringify({ email: 'jane@example.com' }))
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Expired.' }) })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await waitFor(() => expect(result.current.isAuthenticated).toBe(false))
    expect(result.current.user).toBeNull()
    expect(localStorage.getItem('auth_token')).toBeNull()
  })

  it('keeps the admin session aside while impersonating and restores it on exit', () => {
    const admin = { email: 'ada@example.com', name: 'Ada', role: 'admin' }
    const grace = { email: 'grace@example.com', name: 'Grace', role: 'user' }
    localStorage.setItem('auth_token', 'admin-token')
    localStorage.setItem('auth_user', JSON.stringify(admin))
    const { result } = renderHook(() => useAuth(), { wrapper })

    act(() => result.current.startImpersonation({ token: 'impersonation-token', user: grace }))

    expect(result.current.token).toBe('impersonation-token')
    expect(result.current.user).toEqual(grace)
    expect(result.current.impersonator).toEqual(admin)
    expect(localStorage.getItem('auth_impersonator_token')).toBe('admin-token')

    act(() => result.current.stopImpersonation())

    expect(result.current.token).toBe('admin-token')
    expect(result.current.user).toEqual(admin)
    expect(result.current.impersonator).toBeNull()
    expect(localStorage.getItem('auth_token')).toBe('admin-token')
    expect(localStorage.getItem('auth_impersonator_token')).toBeNull()
    expect(localStorage.getItem('auth_impersonator_user')).toBeNull()
  })

  it('returns to the admin session instead of signing out when an impersonation ends', () => {
    const admin = { email: 'ada@example.com', name: 'Ada', role: 'admin' }
    localStorage.setItem('auth_token', 'impersonation-token')
    localStorage.setItem('auth_user', JSON.stringify({ email: 'grace@example.com', role: 'user' }))
    localStorage.setItem('auth_impersonator_token', 'admin-token')
    localStorage.setItem('auth_impersonator_user', JSON.stringify(admin))
    const { result } = renderHook(() => useAuth(), { wrapper })

    expect(result.current.impersonator).toEqual(admin)

    act(() => result.current.logout())

    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.token).toBe('admin-token')
    expect(result.current.user).toEqual(admin)
    expect(result.current.impersonator).toBeNull()
  })

  it('never renews an impersonation session', async () => {
    localStorage.setItem('auth_token', buildAgedToken())
    localStorage.setItem('auth_user', JSON.stringify({ email: 'grace@example.com', role: 'user' }))
    localStorage.setItem('auth_impersonator_token', 'admin-token')
    localStorage.setItem('auth_impersonator_user', JSON.stringify({ email: 'ada@example.com', role: 'admin' }))
    global.fetch = vi.fn()

    renderHook(() => useAuth(), { wrapper })
    await act(async () => {})

    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('ignores a half-stored impersonation', () => {
    localStorage.setItem('auth_token', 'token')
    localStorage.setItem('auth_impersonator_token', 'admin-token')
    localStorage.setItem('auth_impersonator_user', 'not json')
    const { result } = renderHook(() => useAuth(), { wrapper })

    expect(result.current.impersonator).toBeNull()
  })
})
