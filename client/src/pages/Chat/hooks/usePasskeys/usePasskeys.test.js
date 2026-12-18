import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubPasskeyBrowser, restorePasskeyBrowser } from '../../../../__tests__/fake-passkeys.js'
import { usePasskeys } from './usePasskeys.js'

const CONFIG = { enabled: true, passkeys: [], requiresSignIn: false }
const LIST = { ok: true, status: 200, json: async () => CONFIG }
const EXPIRED = { ok: false, status: 401, json: async () => ({ error: 'Token expired.' }) }
let browser

beforeEach(() => {
  browser = stubPasskeyBrowser()
  global.fetch = vi.fn().mockResolvedValueOnce(LIST)
})
afterEach(restorePasskeyBrowser)

describe('usePasskeys', () => {
  it.each([
    { enabled: true, supported: true, passkeys: [], showSignIn: true },
    { enabled: false, supported: true, passkeys: [], showSignIn: false },
    { enabled: true, supported: false, passkeys: [], showSignIn: false },
    { enabled: false, supported: false, passkeys: [{ id: 'one' }], showSignIn: true },
  ])('offers sign-in only for an available action with an older session %o', async options => {
    const { enabled, supported, passkeys, showSignIn } = options
    const config = { enabled, passkeys, requiresSignIn: true }
    vi.stubGlobal('isSecureContext', supported)
    global.fetch = vi.fn().mockResolvedValue({ ...LIST, json: async () => config })
    const onLogout = vi.fn()

    const { result } = renderHook(() => usePasskeys('tok', onLogout))

    expect(result.current.showSignIn).toBe(false)
    await waitFor(() => expect(result.current.config).toEqual(config))
    expect(result.current.showSignIn).toBe(showSignIn)
  })

  it('signs out if the session expired while loading the settings', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(EXPIRED)
    const { result } = renderHook(() => usePasskeys('expired', onLogout))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.loadError).toBeNull()
  })

  it('signs out on an expired session during registration instead of opening a device prompt', async () => {
    const onLogout = vi.fn()
    global.fetch.mockResolvedValueOnce(EXPIRED)
    const { result } = renderHook(() => usePasskeys('tok', onLogout))
    await waitFor(() => expect(result.current.config).toEqual(CONFIG))

    await act(async () => {
      expect(await result.current.add('Phone')).toBe(false)
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(browser.create).not.toHaveBeenCalled()
    expect(result.current.error).toBeNull()
  })

  it('signs out on an expired session while deleting a passkey', async () => {
    const onLogout = vi.fn()
    global.fetch.mockResolvedValueOnce(EXPIRED)
    const { result } = renderHook(() => usePasskeys('tok', onLogout))
    await waitFor(() => expect(result.current.config).toEqual(CONFIG))

    act(() => result.current.confirmRemoval('one'))
    await act(async () => {
      expect(await result.current.remove()).toBe(false)
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
  })

  it('aborts a pending device prompt when the settings close', async () => {
    const onLogout = vi.fn()
    global.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ options: {} }) })
    browser.create.mockReturnValue(new Promise(() => {}))
    const { result, unmount } = renderHook(() => usePasskeys('tok', onLogout))
    await waitFor(() => expect(result.current.config).toEqual(CONFIG))

    await act(async () => {
      void result.current.add('Phone')
    })

    expect(result.current.saving).toBe(true)
    expect(browser.create).toHaveBeenCalledTimes(1)
    const { signal } = browser.create.mock.calls[0][0]
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
  })
})
