import { describe, it, expect, vi, beforeEach } from 'vitest'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const { DEFAULT_SENTRY_ISSUE_LIMIT: DEFAULT_ISSUE_LIMIT, MAX_SENTRY_ISSUE_LIMIT: MAX_ISSUE_LIMIT } =
  await import('../constants.js')
const {
  getSentryToken,
  setSentryToken,
  getSentryOrg,
  setSentryOrg,
  isSentryConfigured,
  getSentryIssueLimit,
  setSentryIssueLimit,
  SENTRY_ISSUE_LIMIT_KEY,
  SENTRY_AUTH_TOKEN_KEY,
  SENTRY_ORG_KEY,
  _resetSentrySettingsCacheForTests,
} = await import('./settings.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetSentrySettingsCacheForTests()
})

describe('getSentryToken / getSentryOrg', () => {
  it('returns the stored values', async () => {
    getConfigValue.mockImplementation(async key =>
      key === SENTRY_AUTH_TOKEN_KEY ? encryptSecret('sntrys_secret') : 'my-org'
    )

    expect(await getSentryToken()).toBe('sntrys_secret')
    expect(await getSentryOrg()).toBe('my-org')
    expect(getConfigValue).toHaveBeenCalledWith(SENTRY_AUTH_TOKEN_KEY)
    expect(getConfigValue).toHaveBeenCalledWith(SENTRY_ORG_KEY)
  })

  it('returns null when unset or empty', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getSentryToken()).toBeNull()
    expect(await getSentryOrg()).toBeNull()

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockResolvedValue('')
    expect(await getSentryToken()).toBeNull()
    expect(await getSentryOrg()).toBeNull()
  })

  it('decrypts a token stored encrypted', async () => {
    getConfigValue.mockImplementation(async key => {
      return key === SENTRY_AUTH_TOKEN_KEY ? encryptSecret('sntrys_secret') : 'my-org'
    })

    expect(await getSentryToken()).toBe('sntrys_secret')
  })

  it('caches each value between calls', async () => {
    getConfigValue.mockImplementation(async key =>
      key === SENTRY_AUTH_TOKEN_KEY ? encryptSecret('sntrys_secret') : 'my-org'
    )

    await getSentryToken()
    await getSentryToken()
    await getSentryOrg()
    await getSentryOrg()

    expect(getConfigValue).toHaveBeenCalledTimes(2)
  })
})

describe('setSentryToken / setSentryOrg', () => {
  it('stores the values', async () => {
    await setSentryToken('sntrys_secret')
    expect(setConfigValue).toHaveBeenCalledWith(SENTRY_AUTH_TOKEN_KEY, expect.stringMatching(/^v1:/))

    await setSentryOrg('my-org')
    expect(setConfigValue).toHaveBeenCalledWith(SENTRY_ORG_KEY, 'my-org')
  })

  it('clears a value on an empty string', async () => {
    await setSentryToken('')
    expect(setConfigValue).toHaveBeenCalledWith(SENTRY_AUTH_TOKEN_KEY, '')
  })

  it('invalidates the cache so the next read reflects the save', async () => {
    getConfigValue.mockResolvedValue(null)
    expect(await getSentryToken()).toBeNull()

    await setSentryToken('sntrys_secret')

    getConfigValue.mockResolvedValue(encryptSecret('sntrys_secret'))
    expect(await getSentryToken()).toBe('sntrys_secret')
  })

  it('only invalidates the saved key, not the other one', async () => {
    getConfigValue.mockResolvedValue('my-org')
    expect(await getSentryOrg()).toBe('my-org')

    await setSentryToken('sntrys_secret')

    getConfigValue.mockClear()
    expect(await getSentryOrg()).toBe('my-org')
    expect(getConfigValue).not.toHaveBeenCalled()
  })
})

describe('isSentryConfigured', () => {
  it('is true only when both the auth token and the org are stored', async () => {
    getConfigValue.mockImplementation(async key =>
      key === SENTRY_AUTH_TOKEN_KEY ? encryptSecret('sntrys_secret') : 'my-org'
    )
    expect(await isSentryConfigured()).toBe(true)

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockImplementation(async key =>
      key === SENTRY_AUTH_TOKEN_KEY ? encryptSecret('sntrys_secret') : null
    )
    expect(await isSentryConfigured()).toBe(false)

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockImplementation(async key => (key === SENTRY_ORG_KEY ? 'my-org' : null))
    expect(await isSentryConfigured()).toBe(false)

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockResolvedValue(null)
    expect(await isSentryConfigured()).toBe(false)
  })
})

describe('getSentryIssueLimit / setSentryIssueLimit', () => {
  it('returns the default when unset', async () => {
    getConfigValue.mockResolvedValue(null)

    expect(await getSentryIssueLimit()).toBe(DEFAULT_ISSUE_LIMIT)
  })

  it('returns the stored limit, as the jsonb column hands it back', async () => {
    getConfigValue.mockResolvedValue(25)

    expect(await getSentryIssueLimit()).toBe(25)
    expect(getConfigValue).toHaveBeenCalledWith(SENTRY_ISSUE_LIMIT_KEY)
  })

  it('falls back to the default for garbage and caps at the maximum', async () => {
    getConfigValue.mockResolvedValue('abc')
    expect(await getSentryIssueLimit()).toBe(DEFAULT_ISSUE_LIMIT)

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockResolvedValue('0')
    expect(await getSentryIssueLimit()).toBe(DEFAULT_ISSUE_LIMIT)

    _resetSentrySettingsCacheForTests()
    getConfigValue.mockResolvedValue(500)
    expect(await getSentryIssueLimit()).toBe(MAX_ISSUE_LIMIT)
  })

  it('stores the limit as a number, clears it with null, and invalidates the cache', async () => {
    getConfigValue.mockResolvedValue(25)
    expect(await getSentryIssueLimit()).toBe(25)

    await setSentryIssueLimit(40)
    getConfigValue.mockResolvedValue(40)
    expect(await getSentryIssueLimit()).toBe(40)

    await setSentryIssueLimit(null)
    getConfigValue.mockResolvedValue('')
    expect(await getSentryIssueLimit()).toBe(DEFAULT_ISSUE_LIMIT)

    expect(setConfigValue).toHaveBeenCalledTimes(2)
    expect(setConfigValue).toHaveBeenNthCalledWith(1, SENTRY_ISSUE_LIMIT_KEY, 40)
    expect(setConfigValue).toHaveBeenNthCalledWith(2, SENTRY_ISSUE_LIMIT_KEY, '')
  })
})
