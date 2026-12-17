import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

const getDb = vi.fn()
const shutdown = vi.fn()
vi.mock('../db/index.js', () => ({ getDb, shutdown }))

const { encryptSecret, decryptSecret } = await import('./secret-cipher.js')
const { encryptStoredSecrets, runCli } = await import('./encrypt-stored-secrets.js')

const dialect = new PgDialect()

let queue = []
let calls = []

function makeChain(op, table = null) {
  const call = { op, table, steps: {} }
  calls.push(call)

  const chain = {
    from: fromTable => {
      call.table = fromTable
      return chain
    },
    where: condition => {
      call.steps.where = condition
      return chain
    },
    set: values => {
      call.steps.values = values
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
      return promise.then(resolve, reject)
    },
  }

  return chain
}

function renderWhere(call) {
  return dialect.sqlToQuery(call.steps.where)
}

function updateCalls() {
  return calls.filter(call => call.op === 'update')
}

function loggedText(spy) {
  return JSON.stringify(spy.mock.calls.map(call => call.map(String)))
}

beforeEach(() => {
  queue = []
  calls = []
  shutdown.mockClear()
  getDb.mockReturnValue({
    select: () => makeChain('select'),
    update: table => makeChain('update', table),
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('encryptStoredSecrets', () => {
  it('encrypts plaintext secrets, skips encrypted ones and reports per-target counts', async () => {
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const encryptedRefreshToken = encryptSecret('refresh-token')
    const failingUpdate = Object.assign(new Error('db down'), { code: 'XX000' })

    queue = [
      [
        { key: 'openai_api_key', value: 'sk-plain' },
        { key: 'github_token', value: 'v1:already:encrypted:blob' },
        { key: 'slack_bot_token', value: '' },
        { key: 'google_drive_credentials', value: { client_email: 'sa@example.com', private_key: 'PRIVATE' } },
      ],
      [{ key: 'openai_api_key' }],
      [{ key: 'google_drive_credentials' }],
      [{ id: 1, secret: encryptedRefreshToken }],
      [{ id: 7, secret: 'grn_plain' }],
      [{ key: 7 }],
      [{ id: 3, secret: 'postgresql://user:pass@host/db' }],
      [],
      [{ id: 4, secret: 'sendcloud-secret' }],
      failingUpdate,
      [
        { id: 5, secret: 'zendesk-token' },
        { id: 8, secret: '' },
      ],
      [{ key: 5 }],
    ]

    const summary = await encryptStoredSecrets()

    expect(summary).toEqual({
      app_config: { migrated: 2, skipped: 2, conflicts: 0, failed: 0 },
      google_connections: { migrated: 0, skipped: 1, conflicts: 0, failed: 0 },
      granola_credentials: { migrated: 1, skipped: 0, conflicts: 0, failed: 0 },
      postgres_connections: { migrated: 0, skipped: 0, conflicts: 1, failed: 0 },
      sendcloud_accounts: { migrated: 0, skipped: 0, conflicts: 0, failed: 1 },
      zendesk_connections: { migrated: 1, skipped: 1, conflicts: 0, failed: 0 },
    })

    const updates = updateCalls()
    expect(updates).toHaveLength(6)

    const openaiUpdate = updates[0]
    expect(openaiUpdate.steps.values.value).toMatch(/^v1:/)
    expect(decryptSecret(openaiUpdate.steps.values.value)).toBe('sk-plain')
    expect(renderWhere(openaiUpdate).params).toEqual(['openai_api_key', '"sk-plain"'])

    const driveUpdate = updates[1]
    expect(driveUpdate.steps.values.value.client_email).toBe('sa@example.com')
    expect(driveUpdate.steps.values.value.private_key).toMatch(/^v1:/)
    expect(decryptSecret(driveUpdate.steps.values.value.private_key)).toBe('PRIVATE')

    const granolaUpdate = updates[2]
    expect(granolaUpdate.steps.values.apiKey).toMatch(/^v1:/)
    expect(decryptSecret(granolaUpdate.steps.values.apiKey)).toBe('grn_plain')
    expect(renderWhere(granolaUpdate).params).toEqual([7, 'grn_plain'])

    const postgresUpdate = updates[3]
    expect(postgresUpdate.steps.values.connectionString).toMatch(/^v1:/)
    expect(decryptSecret(postgresUpdate.steps.values.connectionString)).toBe('postgresql://user:pass@host/db')

    const sendcloudUpdate = updates[4]
    expect(sendcloudUpdate.steps.values.secretKey).toMatch(/^v1:/)
    expect(decryptSecret(sendcloudUpdate.steps.values.secretKey)).toBe('sendcloud-secret')

    const zendeskUpdate = updates[5]
    expect(zendeskUpdate.steps.values.apiToken).toMatch(/^v1:/)
    expect(decryptSecret(zendeskUpdate.steps.values.apiToken)).toBe('zendesk-token')

    const output = `${loggedText(consoleLog)} ${loggedText(consoleError)}`
    for (const secret of [
      'sk-plain',
      'PRIVATE',
      'refresh-token',
      'grn_plain',
      'postgresql://user:pass@host/db',
      'sendcloud-secret',
      'zendesk-token',
    ]) {
      expect(output).not.toContain(secret)
    }
    expect(consoleError).toHaveBeenCalledWith('Failed to encrypt sendcloud_accounts row 4:', 'XX000')
    expect(consoleLog).toHaveBeenCalledTimes(6)
  })

  it('records a failed config update without stopping the other rows', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    queue = [
      [{ key: 'figma_token', value: 'figd-secret' }],
      Object.assign(new Error('write failed'), { code: '08006' }),
      [],
      [],
      [],
      [],
      [],
    ]

    const summary = await encryptStoredSecrets()

    expect(summary.app_config).toEqual({ migrated: 0, skipped: 0, conflicts: 0, failed: 1 })
    expect(consoleError).toHaveBeenCalledWith('Failed to encrypt app_config.figma_token:', '08006')
    expect(loggedText(consoleError)).not.toContain('figd-secret')
  })

  it('does not touch rows that are empty or already encrypted', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})

    queue = [
      [
        { key: 'openai_api_key', value: encryptSecret('sk-stored') },
        { key: 'github_token', value: '' },
      ],
      [{ id: 1, secret: encryptSecret('refresh') }],
      [{ id: 7, secret: encryptSecret('grn') }],
      [{ id: 3, secret: encryptSecret('postgres') }],
      [{ id: 4, secret: encryptSecret('secret') }],
      [{ id: 5, secret: encryptSecret('token') }],
    ]

    const summary = await encryptStoredSecrets()

    expect(updateCalls()).toHaveLength(0)
    expect(summary.app_config).toEqual({ migrated: 0, skipped: 2, conflicts: 0, failed: 0 })
    expect(summary.google_connections).toEqual({ migrated: 0, skipped: 1, conflicts: 0, failed: 0 })
  })
})

describe('runCli', () => {
  afterEach(() => {
    process.exitCode = undefined
  })

  it('finishes cleanly when there is nothing to migrate', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    queue = [[], [], [], [], [], []]
    process.exitCode = undefined

    await runCli()

    expect(process.exitCode).toBeUndefined()
    expect(shutdown).toHaveBeenCalledTimes(1)
  })

  it('sets a failing exit code when a row conflicts', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    queue = [[{ key: 'openai_api_key', value: 'sk-plain' }], [], [], [], [], [], []]
    process.exitCode = undefined

    await runCli()

    expect(process.exitCode).toBe(1)
    expect(shutdown).toHaveBeenCalledTimes(1)
  })

  it('sets a failing exit code and logs only the error kind when the read fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    queue = [Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' })]
    process.exitCode = undefined

    await runCli()

    expect(process.exitCode).toBe(1)
    expect(consoleError).toHaveBeenCalledWith('[secrets] Failed to encrypt stored secrets:', 'ECONNREFUSED')
    expect(loggedText(consoleError)).not.toContain('connection refused')
    expect(shutdown).toHaveBeenCalledTimes(1)
  })
})
