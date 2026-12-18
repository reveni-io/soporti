import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { MAX_PASSKEYS_PER_USER, PASSKEY_CHALLENGE_TTL_MS } from '../constants.js'

const ID = '7b2319da-1e55-4f50-b9cb-7352994bfaca'
const KEY = { credentialId: 'credential', counter: 0, publicKey: Buffer.from('public'), name: 'Phone' }
const CREATED = '2026-01-10T04:05:00.000Z'

let results
let queries

const db = drizzle({
  client: {
    query: async ({ text }, params) => {
      queries.push({ text, params })
      const rows = ['begin', 'commit', 'rollback'].includes(text) ? [] : results.shift()
      return { rows: rows ?? [], fields: [] }
    },
  },
})
vi.mock('./index.js', () => ({ getDb: () => db }))

const {
  consumeChallenge,
  createPasskey,
  deletePasskey,
  findPasskey,
  getPasskeyAccount,
  listCredentialIds,
  listPasskeys,
  recordPasskeyUse,
  saveChallenge,
} = await import('./passkeys.js')

beforeEach(() => {
  queries = []
  results = []
})

describe('passkey challenges', () => {
  it('removes expired challenges and stores a short-lived registration challenge for this account', async () => {
    await saveChallenge('random', 7)

    expect(queries).toHaveLength(2)
    const [prune, insert] = queries
    expect(prune.text).toMatch(/delete from "passkey_challenges".*"expires_at" <=/)
    expect(insert.params.slice(0, 2)).toEqual(['random', 7])
    expect(Date.parse(insert.params[2]) - Date.parse(prune.params[0])).toBe(PASSKEY_CHALLENGE_TTL_MS)
  })

  it('claims a registration challenge atomically only for its owner before expiry', async () => {
    results = [[['random']]]
    expect(await consumeChallenge('random', 7)).toBe('random')

    expect(queries).toHaveLength(1)
    expect(queries[0].text).toMatch(
      /delete from "passkey_challenges".*"challenge" = .*"user_id" = .*"expires_at" > .*returning/
    )
    expect(queries[0].params.slice(0, 2)).toEqual(['random', 7])
  })

  it('separates anonymous sign-in challenges from registration and rejects a missing row', async () => {
    await saveChallenge('signin')
    expect(queries[1].params.slice(0, 2)).toEqual(['signin', null])

    expect(await consumeChallenge('signin')).toBeNull()
    expect(queries[2].text).toContain('"user_id" is null')
    expect(queries[2].params[0]).toBe('signin')
  })
})

describe('getPasskeyAccount', () => {
  it('returns an opaque handle and recovery flags without reading the password hash into the app', async () => {
    results = [[['a@example.org', 'Ada', 'user', ID, true, false]]]

    expect(await getPasskeyAccount(7)).toEqual({
      email: 'a@example.org',
      name: 'Ada',
      role: 'user',
      passkeyHandle: ID,
      hasGoogle: true,
      hasPassword: false,
    })
    expect(queries[0].text).toMatch(/"password_hash" is not null/)
    expect(queries[0].params).toEqual([7])
    expect(await getPasskeyAccount(99)).toBeNull()
  })
})

describe('listPasskeys', () => {
  it('only fetches metadata for this user in newest-first order', async () => {
    results = [[[ID, KEY.name, CREATED, null]]]

    expect(await listPasskeys(7)).toEqual([{ id: ID, name: KEY.name, createdAt: new Date(CREATED), lastUsedAt: null }])
    expect(queries[0].text).not.toMatch(/public_key|credential_id|counter/)
    expect(queries[0].text).toMatch(/where .*"user_id" = .*order by .*"created_at" desc/)
    expect(queries[0].params).toEqual([7])
  })
})

describe('listCredentialIds', () => {
  it('only excludes the signed-in user’s own credentials during registration', async () => {
    results = [[['one'], ['two']]]

    expect(await listCredentialIds(7)).toEqual(['one', 'two'])
    expect(queries[0].text).toMatch(/select "credential_id" from "passkeys" where .*"user_id" = /)
    expect(queries[0].params).toEqual([7])
  })
})

describe('createPasskey', () => {
  it('checks the limit under a user lock and never returns the key material', async () => {
    results = [[[7]], [], [[ID, KEY.name, CREATED, null]]]

    expect(await createPasskey(7, KEY)).toEqual({
      passkey: { id: ID, name: KEY.name, createdAt: new Date(CREATED), lastUsedAt: null },
    })
    expect(queries[1].text).toMatch(/from "users".*for update/)
    expect(queries[1].params).toEqual([7])
    expect(queries[3].text).toContain('on conflict ("credential_id") do nothing')
    expect(queries[3].params).toEqual([7, KEY.name, KEY.credentialId, KEY.publicKey, KEY.counter])
    expect(queries.at(-1).text).toBe('commit')
  })

  it('leaves the existing owner in place when a credential is already registered', async () => {
    expect(await createPasskey(7, KEY)).toEqual({ passkey: null })
    expect(queries[3].text).toContain('do nothing')
  })

  it('refuses another insert when a concurrent registration reached the limit', async () => {
    results = [[[7]], Array.from({ length: MAX_PASSKEYS_PER_USER }, () => [ID])]

    expect(await createPasskey(7, KEY)).toEqual({ limitReached: true })
    expect(queries.some(query => query.text.startsWith('insert'))).toBe(false)
  })
})

describe('deletePasskey', () => {
  it('deletes exactly one owned passkey when the account has another way to sign in', async () => {
    results = [[[7]], [[ID]], [[ID]]]

    expect(await deletePasskey(7, ID, true)).toEqual({ deleted: true })
    expect(queries[3].text).toMatch(/delete from "passkeys" where .*"user_id" = .* and .*"id" = /)
    expect(queries[3].params).toEqual([7, ID])
  })

  it('keeps the last method under a lock but lets the owner delete a spare', async () => {
    results = [[[7]], [[ID]], [[7]], [[ID], ['other']], [[ID]]]

    expect(await deletePasskey(7, ID, false)).toEqual({ lastPasskey: true })
    expect(queries[1].text).toMatch(/from "users".*for update/)
    expect(queries.some(query => query.text.startsWith('delete'))).toBe(false)
    expect(await deletePasskey(7, ID, false)).toEqual({ deleted: true })
  })

  it('does not distinguish an unowned key from a missing one', async () => {
    results = [[[7]], [['other']], []]

    expect(await deletePasskey(7, ID, false)).toEqual({ deleted: false })
  })
})

describe('findPasskey', () => {
  it('fetches the current identity and role from the account bound to the credential', async () => {
    results = [[[ID, KEY.credentialId, KEY.publicKey, '4294967295', 7, 'a@example.org', 'Ada', null, 'admin', ID]]]

    expect(await findPasskey(KEY.credentialId)).toEqual({
      id: ID,
      credentialId: KEY.credentialId,
      publicKey: KEY.publicKey,
      counter: 4294967295,
      user: { id: 7, email: 'a@example.org', name: 'Ada', picture: null, role: 'admin', passkeyHandle: ID },
    })
    expect(queries[0].text).toMatch(/inner join "users".*"users"."id" = "passkeys"."user_id"/)
    expect(queries[0].params).toEqual([KEY.credentialId])
    expect(await findPasskey('unknown')).toBeNull()
  })
})

describe('recordPasskeyUse', () => {
  it('only updates a live credential if the verified counter is still current', async () => {
    results = [[[ID]], []]
    const stored = { id: ID, user: { id: 7 }, counter: 11 }

    expect(await recordPasskeyUse(stored, 12)).toBe(true)
    expect(queries[0].text).toMatch(
      /update "passkeys" set "counter".*"last_used_at".*where .*"id" = .*"user_id" = .*"counter" = /
    )
    expect(queries[0].params).toEqual([12, expect.any(String), ID, 7, 11])
    expect(await recordPasskeyUse(stored, 12)).toBe(false)
  })
})
