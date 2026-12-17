import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const {
  getWebSearchProvider,
  setWebSearchProvider,
  getWebSearchApiKey,
  setWebSearchApiKey,
  WEB_SEARCH_PROVIDER_KEY,
  _resetWebSearchSettingsCacheForTests,
} = await import('./settings.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetWebSearchSettingsCacheForTests()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('getWebSearchProvider', () => {
  it('returns the stored provider', async () => {
    getConfigValue.mockResolvedValue('firecrawl')

    expect(await getWebSearchProvider()).toBe('firecrawl')
    expect(getConfigValue).toHaveBeenCalledTimes(1)
    expect(getConfigValue).toHaveBeenCalledWith(WEB_SEARCH_PROVIDER_KEY)
  })

  it('returns null when none was picked', async () => {
    getConfigValue.mockResolvedValue(null)

    expect(await getWebSearchProvider()).toBeNull()
  })
})

describe('getWebSearchApiKey', () => {
  it('reads the key stored for that provider', async () => {
    getConfigValue.mockImplementation(async key =>
      key === 'firecrawl_api_key' ? encryptSecret('fc-secret') : encryptSecret('tvly-secret')
    )

    expect(await getWebSearchApiKey('firecrawl')).toBe('fc-secret')
    expect(await getWebSearchApiKey('tavily')).toBe('tvly-secret')
    expect(getConfigValue).toHaveBeenCalledWith('firecrawl_api_key')
    expect(getConfigValue).toHaveBeenCalledWith('tavily_api_key')
  })

  it('returns null when the key is unset or empty', async () => {
    getConfigValue.mockResolvedValue('')

    expect(await getWebSearchApiKey('tavily')).toBeNull()
  })

  it('decrypts an API key stored encrypted', async () => {
    getConfigValue.mockResolvedValue(encryptSecret('fc-secret'))

    expect(await getWebSearchApiKey('firecrawl')).toBe('fc-secret')
  })

  it('caches each value between calls and reads it again once the cache expires', async () => {
    vi.useFakeTimers()
    getConfigValue.mockResolvedValueOnce(encryptSecret('tvly-old')).mockResolvedValueOnce(encryptSecret('tvly-new'))

    expect(await getWebSearchApiKey('tavily')).toBe('tvly-old')
    expect(await getWebSearchApiKey('tavily')).toBe('tvly-old')
    vi.advanceTimersByTime(60_001)
    expect(await getWebSearchApiKey('tavily')).toBe('tvly-new')
    expect(getConfigValue).toHaveBeenCalledTimes(2)
  })
})

describe('setters', () => {
  it('stores the provider and drops the cached one', async () => {
    getConfigValue.mockResolvedValueOnce('tavily').mockResolvedValueOnce('firecrawl')
    await getWebSearchProvider()

    await setWebSearchProvider('firecrawl')

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith(WEB_SEARCH_PROVIDER_KEY, 'firecrawl')
    expect(await getWebSearchProvider()).toBe('firecrawl')
  })

  it('stores a key under its provider and drops the cached one', async () => {
    getConfigValue.mockResolvedValueOnce(encryptSecret('fc-old')).mockResolvedValueOnce(encryptSecret('fc-new'))
    await getWebSearchApiKey('firecrawl')

    await setWebSearchApiKey('firecrawl', 'fc-new')

    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('firecrawl_api_key', expect.stringMatching(/^v1:/))
    expect(await getWebSearchApiKey('firecrawl')).toBe('fc-new')
  })
})
