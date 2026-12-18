import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const { getAuthMethods, setAuthMethods, AUTH_METHODS_KEY, _resetAuthMethodsCacheForTests } =
  await import('./auth-methods.js')

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetAuthMethodsCacheForTests()
})

describe('getAuthMethods', () => {
  it('returns the stored toggles', async () => {
    getConfigValue.mockResolvedValue({ google: true, password: false, passkey: true })

    expect(await getAuthMethods()).toEqual({ google: true, password: false, passkey: true })
    expect(getConfigValue).toHaveBeenCalledWith(AUTH_METHODS_KEY)
  })

  it('defaults to Google and passkeys off and password on when no row exists', async () => {
    getConfigValue.mockResolvedValue(null)

    expect(await getAuthMethods()).toEqual({ google: false, password: true, passkey: false })
  })

  it('fills malformed values with the defaults', async () => {
    getConfigValue.mockResolvedValue({ google: 'yes', passkey: 'true' })

    expect(await getAuthMethods()).toEqual({ google: false, password: true, passkey: false })
  })

  it('leaves passkeys off for existing deployments', async () => {
    getConfigValue.mockResolvedValue({ google: true, password: false })

    expect(await getAuthMethods()).toEqual({ google: true, password: false, passkey: false })
  })

  it('caches between reads', async () => {
    getConfigValue.mockResolvedValue({ google: true, password: true, passkey: false })

    await getAuthMethods()
    await getAuthMethods()

    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })
})

describe('setAuthMethods', () => {
  it('preserves the passkey setting when an older client omits it', async () => {
    getConfigValue.mockResolvedValue({ google: true, password: false, passkey: true })

    await setAuthMethods({ google: false, password: true })

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(AUTH_METHODS_KEY, { google: false, password: true, passkey: true })
  })

  it('persists the toggles and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getAuthMethods()).toEqual({ google: false, password: true, passkey: false })

    getConfigValue.mockResolvedValue({ google: true, password: true, passkey: false })
    const result = await setAuthMethods({ google: true, password: true, passkey: false })

    expect(result).toEqual({ google: true, password: true, passkey: false })
    expect(setConfigValue).toHaveBeenCalledWith(AUTH_METHODS_KEY, { google: true, password: true, passkey: false })
    expect(await getAuthMethods()).toEqual({ google: true, password: true, passkey: false })
  })
})
