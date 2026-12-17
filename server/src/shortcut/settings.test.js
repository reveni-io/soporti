import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const {
  getShortcutToken,
  setShortcutToken,
  getShortcutWritesEnabled,
  setShortcutWritesEnabled,
  isShortcutConfigured,
  areShortcutWritesEnabled,
  SHORTCUT_TOKEN_KEY,
  SHORTCUT_WRITES_KEY,
  _resetShortcutSettingsCacheForTests,
} = await import('./settings.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')

function storedConfig(values) {
  getConfigValue.mockImplementation(async key => values[key] ?? null)
}

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetShortcutSettingsCacheForTests()
})

describe('getShortcutToken', () => {
  it('returns the stored token', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('shortcut-token'))

    expect(await getShortcutToken()).toBe('shortcut-token')
    expect(getConfigValue).toHaveBeenCalledWith(SHORTCUT_TOKEN_KEY)
  })

  it('returns null when unset or empty', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getShortcutToken()).toBeNull()

    _resetShortcutSettingsCacheForTests()
    getConfigValue.mockResolvedValue('')
    expect(await getShortcutToken()).toBeNull()
  })

  it('decrypts a token stored encrypted', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('shortcut-token'))

    expect(await getShortcutToken()).toBe('shortcut-token')
  })

  it('caches the value between calls', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('shortcut-token'))

    await getShortcutToken()
    await getShortcutToken()

    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })
})

describe('setShortcutToken', () => {
  it('stores the token encrypted', async () => {
    await setShortcutToken('shortcut-token')
    expect(setConfigValue).toHaveBeenCalledWith(SHORTCUT_TOKEN_KEY, expect.stringMatching(/^v1:/))
  })

  it('clears the token on an empty string', async () => {
    await setShortcutToken('')
    expect(setConfigValue).toHaveBeenCalledWith(SHORTCUT_TOKEN_KEY, '')
  })

  it('invalidates the cache so the next read reflects the save', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getShortcutToken()).toBeNull()

    await setShortcutToken('shortcut-token')

    getConfigValue.mockResolvedValue(encryptSecret('shortcut-token'))
    expect(await getShortcutToken()).toBe('shortcut-token')
  })
})

describe('isShortcutConfigured', () => {
  it('reflects whether a token is stored', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('shortcut-token'))
    expect(await isShortcutConfigured()).toBe(true)

    _resetShortcutSettingsCacheForTests()
    getConfigValue.mockResolvedValue(null)
    expect(await isShortcutConfigured()).toBe(false)
  })
})

describe('getShortcutWritesEnabled', () => {
  it('returns false when nothing is stored', async () => {
    storedConfig({})

    expect(await getShortcutWritesEnabled()).toBe(false)
    expect(getConfigValue).toHaveBeenCalledWith(SHORTCUT_WRITES_KEY)
  })

  it('returns the stored flag', async () => {
    storedConfig({ [SHORTCUT_WRITES_KEY]: true })

    expect(await getShortcutWritesEnabled()).toBe(true)
  })

  it('caches the value between calls', async () => {
    storedConfig({ [SHORTCUT_WRITES_KEY]: true })

    await getShortcutWritesEnabled()
    await getShortcutWritesEnabled()

    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })
})

describe('setShortcutWritesEnabled', () => {
  it('stores the flag and invalidates the cache', async () => {
    storedConfig({})
    expect(await getShortcutWritesEnabled()).toBe(false)

    await setShortcutWritesEnabled(true)
    expect(setConfigValue).toHaveBeenCalledWith(SHORTCUT_WRITES_KEY, true)

    storedConfig({ [SHORTCUT_WRITES_KEY]: true })
    expect(await getShortcutWritesEnabled()).toBe(true)
  })

  it('leaves the token cache untouched', async () => {
    storedConfig({ [SHORTCUT_TOKEN_KEY]: encryptSecret('shortcut-token') })
    await getShortcutToken()

    await setShortcutWritesEnabled(true)
    await getShortcutToken()

    expect(getConfigValue).toHaveBeenCalledTimes(1)
  })
})

describe('areShortcutWritesEnabled', () => {
  it('is true only when the token is stored and writes are enabled', async () => {
    storedConfig({ [SHORTCUT_TOKEN_KEY]: encryptSecret('shortcut-token'), [SHORTCUT_WRITES_KEY]: true })
    expect(await areShortcutWritesEnabled()).toBe(true)

    _resetShortcutSettingsCacheForTests()
    storedConfig({ [SHORTCUT_TOKEN_KEY]: encryptSecret('shortcut-token') })
    expect(await areShortcutWritesEnabled()).toBe(false)

    _resetShortcutSettingsCacheForTests()
    storedConfig({ [SHORTCUT_WRITES_KEY]: true })
    expect(await areShortcutWritesEnabled()).toBe(false)
  })
})
