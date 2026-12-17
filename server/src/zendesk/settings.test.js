import { describe, it, expect, vi, beforeEach } from 'vitest'

const getZendeskConnection = vi.fn()
const saveZendeskCredentials = vi.fn()
const updateZendeskOptions = vi.fn()
const deleteZendeskConnection = vi.fn()
vi.mock('../db/zendesk-connections.js', () => ({
  getZendeskConnection,
  saveZendeskCredentials,
  updateZendeskOptions,
  deleteZendeskConnection,
}))

const settings = await import('./settings.js')
const { runAsImpersonation } = await import('../auth/impersonation.js')
const { encryptSecret } = await import('../auth/secret-cipher.js')
const {
  INVALID_ZENDESK_CONNECTION,
  describeZendeskConnection,
  connectZendesk,
  disconnectZendesk,
  setZendeskWrites,
  isZendeskConfigured,
  _resetZendeskSettingsCacheForTests,
} = settings

const API_TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789ABCD'
const CREDENTIALS = { subdomain: 'acme', email: 'ana@acme.com', apiToken: API_TOKEN }
const CONNECTION = { ...CREDENTIALS, writesEnabled: false }
const STORED_CONNECTION = { ...CONNECTION, apiToken: encryptSecret(API_TOKEN) }
const ADMIN = { id: 1, email: 'ada@example.com' }

beforeEach(() => {
  vi.clearAllMocks()
  _resetZendeskSettingsCacheForTests()
})

describe('describeZendeskConnection', () => {
  it('never exposes the API token', () => {
    expect(describeZendeskConnection(CONNECTION)).toEqual({
      connected: true,
      subdomain: 'acme',
      email: 'ana@acme.com',
      writesEnabled: false,
    })
  })

  it('describes a missing connection as disconnected', () => {
    expect(describeZendeskConnection(null)).toEqual({
      connected: false,
      subdomain: null,
      email: null,
      writesEnabled: false,
    })
  })
})

describe('getZendeskConnection', () => {
  it('returns null without a user id, without touching the database', async () => {
    expect(await settings.getZendeskConnection(null)).toBeNull()
    expect(getZendeskConnection).not.toHaveBeenCalled()
  })

  it('hides the connection from an admin viewing Soporti as the user, even once it is cached', async () => {
    getZendeskConnection.mockResolvedValue(STORED_CONNECTION)
    await settings.getZendeskConnection(7)

    expect(await runAsImpersonation(ADMIN, () => settings.getZendeskConnection(7))).toBeNull()
    expect(await runAsImpersonation(ADMIN, () => isZendeskConfigured(7))).toBe(false)
    expect(getZendeskConnection).toHaveBeenCalledTimes(1)
  })

  it('decrypts the API token stored encrypted', async () => {
    getZendeskConnection.mockResolvedValue(STORED_CONNECTION)

    expect(await settings.getZendeskConnection(7)).toEqual(CONNECTION)
  })

  it('caches per user without leaking one connection to another user', async () => {
    getZendeskConnection.mockImplementation(async userId => (userId === 7 ? STORED_CONNECTION : null))

    expect(await settings.getZendeskConnection(7)).toEqual(CONNECTION)
    expect(await settings.getZendeskConnection(7)).toEqual(CONNECTION)
    expect(await settings.getZendeskConnection(8)).toBeNull()

    expect(getZendeskConnection).toHaveBeenCalledTimes(2)
    expect(getZendeskConnection).toHaveBeenCalledWith(8)
  })
})

describe('connectZendesk', () => {
  it('stores the trimmed credentials encrypted and returns the saved connection decrypted', async () => {
    saveZendeskCredentials.mockResolvedValue({ ...CONNECTION, apiToken: encryptSecret(API_TOKEN) })

    const connection = await connectZendesk(7, {
      subdomain: ' acme ',
      email: ' ana@acme.com ',
      apiToken: ` ${API_TOKEN} `,
    })

    expect(saveZendeskCredentials).toHaveBeenCalledTimes(1)
    expect(saveZendeskCredentials).toHaveBeenCalledWith(7, {
      ...CREDENTIALS,
      apiToken: expect.stringMatching(/^v1:/),
    })
    expect(connection).toEqual(CONNECTION)
  })

  it('accepts the full host or url of the account as the subdomain', async () => {
    await connectZendesk(7, { ...CREDENTIALS, subdomain: 'Acme.zendesk.com' })
    await connectZendesk(7, { ...CREDENTIALS, subdomain: 'https://acme.zendesk.com/agent' })

    const encryptedCredentials = { ...CREDENTIALS, apiToken: expect.stringMatching(/^v1:/) }
    expect(saveZendeskCredentials).toHaveBeenNthCalledWith(1, 7, encryptedCredentials)
    expect(saveZendeskCredentials).toHaveBeenNthCalledWith(2, 7, encryptedCredentials)
  })

  it('forgets the cached connection so the next read sees the new one', async () => {
    getZendeskConnection.mockResolvedValueOnce(null).mockResolvedValueOnce(STORED_CONNECTION)
    await settings.getZendeskConnection(7)

    await connectZendesk(7, CREDENTIALS)

    expect(await settings.getZendeskConnection(7)).toEqual(CONNECTION)
  })

  it('rejects an invalid subdomain, email or token with a tagged error, without writing anything', async () => {
    await expect(connectZendesk(7, { ...CREDENTIALS, subdomain: 'not a host' })).rejects.toThrow(/subdomain/)
    await expect(connectZendesk(7, { ...CREDENTIALS, email: 'ana' })).rejects.toThrow(/email/)
    await expect(connectZendesk(7, { ...CREDENTIALS, apiToken: 'short' })).rejects.toThrow(/API token/)
    await expect(connectZendesk(7, {})).rejects.toThrow(expect.objectContaining({ code: INVALID_ZENDESK_CONNECTION }))
    expect(saveZendeskCredentials).not.toHaveBeenCalled()
  })
})

describe('disconnectZendesk', () => {
  it('deletes the connection and forgets the cached one', async () => {
    getZendeskConnection.mockResolvedValueOnce(STORED_CONNECTION)
    await settings.getZendeskConnection(7)

    await disconnectZendesk(7)
    getZendeskConnection.mockResolvedValueOnce(null)

    expect(deleteZendeskConnection).toHaveBeenCalledWith(7)
    expect(await isZendeskConfigured(7)).toBe(false)
  })
})

describe('setZendeskWrites', () => {
  it('updates the write toggle and invalidates the cache', async () => {
    getZendeskConnection.mockResolvedValueOnce(STORED_CONNECTION)
    expect((await settings.getZendeskConnection(7)).writesEnabled).toBe(false)
    updateZendeskOptions.mockResolvedValue({ ...STORED_CONNECTION, writesEnabled: true })
    getZendeskConnection.mockResolvedValueOnce({ ...STORED_CONNECTION, writesEnabled: true })

    const connection = await setZendeskWrites(7, true)

    expect(updateZendeskOptions).toHaveBeenCalledWith(7, { writesEnabled: true })
    expect(connection.writesEnabled).toBe(true)
    expect((await settings.getZendeskConnection(7)).writesEnabled).toBe(true)
  })

  it('returns null when the user is not connected', async () => {
    updateZendeskOptions.mockResolvedValue(null)

    expect(await setZendeskWrites(7, true)).toBeNull()
  })
})

describe('isZendeskConfigured', () => {
  it('is true only for a user with a connection', async () => {
    getZendeskConnection.mockImplementation(async userId => (userId === 7 ? STORED_CONNECTION : null))

    expect(await isZendeskConfigured(7)).toBe(true)
    expect(await isZendeskConfigured(8)).toBe(false)
    expect(await isZendeskConfigured(null)).toBe(false)
  })
})
