import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assertionFixture,
  passkeyAccountFixture,
  registrationFixture,
  storedPasskeyFixture,
} from '../__fixtures__/passkeys.js'
import { MAX_PASSKEYS_PER_USER, MAX_PASSKEY_NAME_LENGTH } from '../constants.js'

vi.mock('../db/passkeys.js')
vi.mock('../db/api-keys.js')
vi.mock('../db/users.js', async importOriginal => {
  return { ...(await importOriginal()), findUserById: vi.fn(), touchLastLogin: vi.fn() }
})
vi.mock('../auth/auth-methods.js')
vi.mock('../auth/allowed-domains.js')
vi.mock('../auth/google-settings.js')

const keys = await import('../db/passkeys.js')
const { findActiveApiKeyByHash } = await import('../db/api-keys.js')
const { findUserById, touchLastLogin } = await import('../db/users.js')
const { getAuthMethods } = await import('../auth/auth-methods.js')
const { getAllowedDomains } = await import('../auth/allowed-domains.js')
const { getGoogleClientId } = await import('../auth/google-settings.js')
const { createSession, createImpersonationSession, getSessionUser, requireAuth } = await import('../middleware/auth.js')
const { setupSecurity } = await import('../middleware/security.js')
const router = (await import('./passkeys.js')).default

const ORIGIN = 'https://soporti.test'
const BASE = '/api/auth/passkeys'
const LOGIN_OPTIONS = BASE + '/login/options'
const LOGIN_VERIFY = BASE + '/login/verify'
const REGISTER_OPTIONS = BASE + '/register/options'
const REGISTER_VERIFY = BASE + '/register/verify'
const KEY = { id: storedPasskeyFixture.id, name: 'My phone', createdAt: '2026-03-18T12:30:00.000Z', lastUsedAt: null }
const DELETE_PATH = BASE + '/' + KEY.id
const USER = passkeyAccountFixture
const ADMIN = { id: 1, email: 'admin@example.org', name: 'Admin', role: 'admin' }
const FAILED_LOGIN = { error: 'Could not verify the passkey. Please try again.' }

let app

function post(path) {
  return request(app).post(path).set('Origin', ORIGIN)
}

function session(user = USER) {
  return 'Bearer ' + createSession(user)
}

beforeEach(() => {
  vi.resetAllMocks()
  app = express()
  setupSecurity(app)
  app.use(express.json())
  app.use(requireAuth)
  app.use(BASE, router)

  getAuthMethods.mockResolvedValue({ passkey: true, google: false, password: true })
  keys.getPasskeyAccount.mockResolvedValue({ ...USER, hasPassword: true })
  keys.listCredentialIds.mockResolvedValue([])
  keys.listPasskeys.mockResolvedValue([KEY])
  keys.createPasskey.mockResolvedValue({ passkey: KEY })
  keys.deletePasskey.mockResolvedValue({ deleted: true })
  keys.consumeChallenge.mockImplementation(async challenge => challenge)
  keys.findPasskey.mockResolvedValue(storedPasskeyFixture)
  keys.recordPasskeyUse.mockResolvedValue(true)
  findUserById.mockResolvedValue(ADMIN)
  findActiveApiKeyByHash.mockResolvedValue({ userId: USER.id, id: 1, email: USER.email })
})

describe('passkey policy', () => {
  it.each([LOGIN_OPTIONS, LOGIN_VERIFY, REGISTER_OPTIONS, REGISTER_VERIFY])(
    'checks the admin toggle on %s',
    async path => {
      getAuthMethods.mockResolvedValue({ passkey: false })

      const res = await post(path).set('Authorization', session()).send({})
      expect(res.status).toBe(403)
      expect(res.body.error).toMatch(/disabled/)
      expect(keys.saveChallenge).not.toHaveBeenCalled()
      expect(keys.consumeChallenge).not.toHaveBeenCalled()
    }
  )

  it('does not infer an origin from the host or forwarded headers', async () => {
    const res = await request(app)
      .post(LOGIN_OPTIONS)
      .set('Host', 'other.test')
      .set('X-Forwarded-Host', 'other.test')
      .set('Origin', 'https://other.test')

    expect(res.status).toBe(403)
    expect((await request(app).post(LOGIN_OPTIONS)).status).toBe(403)
    expect(keys.saveChallenge).not.toHaveBeenCalled()
  })

  it.each([
    ['get', BASE],
    ['delete', DELETE_PATH],
    ['post', REGISTER_OPTIONS],
    ['post', REGISTER_VERIFY],
  ])('rejects anonymous, API key and impersonation access to %s %s', async (method, path) => {
    const impersonation = 'Bearer ' + createImpersonationSession(USER, ADMIN)
    const anonymous = await request(app)[method](path).set('Origin', ORIGIN)
    const apiKey = await request(app)[method](path).set('Origin', ORIGIN).set('Authorization', 'Bearer sop_test')
    const admin = await request(app)[method](path).set('Origin', ORIGIN).set('Authorization', impersonation)

    expect(anonymous.status).toBe(401)
    expect(apiKey.status).toBe(403)
    expect(apiKey.body.error).toMatch(/API keys/)
    expect(admin.status).toBe(403)
    expect(admin.body.error).toMatch(/another user/)
    expect(keys.listPasskeys).not.toHaveBeenCalled()
    expect(keys.deletePasskey).not.toHaveBeenCalled()
    expect(keys.createPasskey).not.toHaveBeenCalled()
  })

  it('allows older sessions to see metadata but blocks new challenges and removals', async () => {
    const stale = 'Bearer ' + createSession(USER, Math.floor(Date.now() / 1000) - 601)
    const res = await request(app).get(BASE).set('Authorization', stale)
    expect(res.body).toEqual({ passkeys: [KEY], enabled: true, requiresSignIn: true })
    expect(res.headers['cache-control']).toBe('no-store')
    expect(keys.listPasskeys).toHaveBeenCalledTimes(1)
    expect(keys.listPasskeys).toHaveBeenCalledWith(USER.id)

    expect((await post(REGISTER_OPTIONS).set('Authorization', stale)).status).toBe(403)
    expect((await request(app).delete(DELETE_PATH).set('Authorization', stale)).status).toBe(403)
    expect(keys.saveChallenge).not.toHaveBeenCalled()
    expect(keys.deletePasskey).not.toHaveBeenCalled()
  })

  it('allows revocation even when the method is disabled', async () => {
    getAuthMethods.mockResolvedValue({ passkey: false })
    const res = await request(app).get(BASE).set('Authorization', session())
    expect(res.body).toEqual({ passkeys: [KEY], enabled: false, requiresSignIn: false })

    expect((await request(app).delete(DELETE_PATH).set('Authorization', session())).status).toBe(200)
  })
})

describe('passkey registration', () => {
  it('finishes a pending registration if the ten-minute window closes during the prompt', async () => {
    const now = Date.now()
    const auth = 'Bearer ' + createSession(USER, Math.floor(now / 1000) - 570)
    const options = await post(REGISTER_OPTIONS).set('Authorization', auth)
    expect(options.status).toBe(200)
    const { challenge } = options.body.options
    expect(keys.saveChallenge).toHaveBeenCalledWith(challenge, USER.id)

    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 90_000)
    try {
      const body = { name: KEY.name, credential: registrationFixture({ challenge }) }
      const res = await post(REGISTER_VERIFY).set('Authorization', auth).send(body)
      expect(res.status).toBe(201)
      expect(res.body).toEqual({ passkey: KEY })
      expect(keys.consumeChallenge).toHaveBeenCalledWith(challenge, USER.id)

      keys.consumeChallenge.mockResolvedValue(null)
      expect((await post(REGISTER_VERIFY).set('Authorization', auth).send(body)).status).toBe(400)
      expect(keys.createPasskey).toHaveBeenCalledTimes(1)
      expect((await post(REGISTER_OPTIONS).set('Authorization', auth)).status).toBe(403)
      expect((await request(app).delete(DELETE_PATH).set('Authorization', auth)).status).toBe(403)
    } finally {
      clock.mockRestore()
    }
  })

  it('binds options and verification to the signed-in user and excludes existing credentials', async () => {
    keys.listCredentialIds.mockResolvedValue(['previous'])
    const auth = session()
    const options = await post(REGISTER_OPTIONS).set('Authorization', auth).send({ userId: ADMIN.id })
    expect(options.status).toBe(200)
    expect(options.headers['cache-control']).toBe('no-store')
    const { challenge, user, excludeCredentials } = options.body.options
    expect(user.name).toBe(USER.email)
    expect(excludeCredentials).toEqual([{ type: 'public-key', id: 'previous' }])
    expect(keys.saveChallenge).toHaveBeenCalledTimes(1)
    expect(keys.saveChallenge).toHaveBeenCalledWith(challenge, USER.id)

    const credential = registrationFixture({ challenge })
    const res = await post(REGISTER_VERIFY)
      .set('Authorization', auth)
      .send({ name: '  My phone  ', credential, userId: ADMIN.id, counter: 99 })
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ passkey: KEY })
    expect(keys.consumeChallenge).toHaveBeenCalledTimes(1)
    expect(keys.consumeChallenge).toHaveBeenCalledWith(challenge, USER.id)
    expect(keys.createPasskey).toHaveBeenCalledTimes(1)
    expect(keys.createPasskey).toHaveBeenCalledWith(USER.id, {
      name: KEY.name,
      credentialId: credential.id,
      publicKey: storedPasskeyFixture.publicKey,
      counter: 0,
    })
  })

  it('does not issue options for a deleted account or one without an email', async () => {
    keys.getPasskeyAccount.mockResolvedValueOnce(null).mockResolvedValueOnce({ email: null })

    expect((await post(REGISTER_OPTIONS).set('Authorization', session())).status).toBe(401)
    expect((await post(REGISTER_OPTIONS).set('Authorization', session())).status).toBe(401)
    expect(keys.saveChallenge).not.toHaveBeenCalled()
  })

  it('rejects expired, used or unowned registration challenges', async () => {
    keys.consumeChallenge.mockResolvedValue(null)
    const res = await post(REGISTER_VERIFY)
      .set('Authorization', session())
      .send({ name: KEY.name, credential: registrationFixture() })

    expect(res.status).toBe(400)
    expect(keys.createPasskey).not.toHaveBeenCalled()
  })

  it('enforces the limit both before prompting the user and at insert time', async () => {
    keys.listCredentialIds.mockResolvedValue(Array(MAX_PASSKEYS_PER_USER).fill('key'))
    expect((await post(REGISTER_OPTIONS).set('Authorization', session())).status).toBe(422)
    expect(keys.saveChallenge).not.toHaveBeenCalled()

    keys.createPasskey.mockResolvedValue({ limitReached: true })
    const res = await post(REGISTER_VERIFY)
      .set('Authorization', session())
      .send({ name: KEY.name, credential: registrationFixture() })
    expect(res.status).toBe(422)
    expect(res.body.error).toMatch(/only have/)
  })

  it('reports duplicate credentials without exposing their owner', async () => {
    keys.createPasskey.mockResolvedValue({ passkey: null })
    const res = await post(REGISTER_VERIFY)
      .set('Authorization', session())
      .send({ name: KEY.name, credential: registrationFixture() })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This passkey is already registered.' })
  })

  it.each([null, '  ', 7, 'a'.repeat(MAX_PASSKEY_NAME_LENGTH + 1)])('rejects an invalid name %j', async name => {
    const res = await post(REGISTER_VERIFY)
      .set('Authorization', session())
      .send({ name, credential: registrationFixture() })
    expect(res.status).toBe(400)
    expect(keys.createPasskey).not.toHaveBeenCalled()
  })

  it('rejects incomplete credentials without ending the session', async () => {
    const res = await post(REGISTER_VERIFY).set('Authorization', session()).send({ name: KEY.name })
    expect(res.status).toBe(400)
    expect(keys.createPasskey).not.toHaveBeenCalled()
  })
})

describe('passkey sign-in', () => {
  it('limits challenges and verification attempts independently', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post(LOGIN_OPTIONS)).status).toBe(200)
      expect((await post(LOGIN_VERIFY).send({})).status).toBe(401)
    }

    expect((await post(LOGIN_OPTIONS)).status).toBe(429)
    expect((await post(LOGIN_VERIFY).send({})).status).toBe(429)
    expect(keys.saveChallenge).toHaveBeenCalledTimes(10)
  })

  it('uses an anonymous one-time challenge to sign in the owner and rejects a replay', async () => {
    const options = await post(LOGIN_OPTIONS).send({ email: ADMIN.email })
    expect(options.status).toBe(200)
    expect(options.headers['cache-control']).toBe('no-store')
    const { challenge, allowCredentials } = options.body.options
    expect(allowCredentials).toEqual([])
    expect(keys.saveChallenge).toHaveBeenCalledTimes(1)
    expect(keys.saveChallenge).toHaveBeenCalledWith(challenge)

    const credential = assertionFixture({ challenge })
    const res = await post(LOGIN_VERIFY).send({ credential, userId: ADMIN.id, role: 'admin' })
    expect(res.status).toBe(200)
    expect(getSessionUser(res.body.token)).toEqual({ id: USER.id, email: USER.email, name: USER.name, role: 'user' })
    expect(res.body.user).toEqual({ email: USER.email, name: USER.name, picture: null, role: USER.role })
    expect(keys.consumeChallenge).toHaveBeenCalledTimes(1)
    expect(keys.consumeChallenge).toHaveBeenCalledWith(challenge)
    expect(keys.recordPasskeyUse).toHaveBeenCalledTimes(1)
    expect(keys.recordPasskeyUse).toHaveBeenCalledWith(storedPasskeyFixture, 1)
    expect(touchLastLogin).toHaveBeenCalledTimes(1)
    expect(touchLastLogin).toHaveBeenCalledWith(USER.id)

    keys.consumeChallenge.mockResolvedValue(null)
    const replay = await post(LOGIN_VERIFY).send({ credential })
    expect(replay.status).toBe(401)
    expect(replay.body).toEqual(FAILED_LOGIN)
    expect(keys.findPasskey).toHaveBeenCalledTimes(1)
    expect(keys.findPasskey).toHaveBeenCalledWith(credential.id)
  })

  it('returns the same error for malformed, unknown and incorrectly signed credentials', async () => {
    const credential = assertionFixture()
    keys.findPasskey.mockResolvedValueOnce(null)

    const malformed = await post(LOGIN_VERIFY).send({})
    const unknown = await post(LOGIN_VERIFY).send({ credential })
    credential.response.signature = 'AA'
    const invalid = await post(LOGIN_VERIFY).send({ credential })

    for (const res of [malformed, unknown, invalid]) {
      expect(res.status).toBe(401)
      expect(res.body).toEqual(FAILED_LOGIN)
    }
    expect(keys.recordPasskeyUse).not.toHaveBeenCalled()
    expect(touchLastLogin).not.toHaveBeenCalled()
  })

  it('does not issue a session if the key was removed or changed during verification', async () => {
    keys.recordPasskeyUse.mockResolvedValue(false)
    const res = await post(LOGIN_VERIFY).send({ credential: assertionFixture() })

    expect(res.status).toBe(401)
    expect(res.body).toEqual(FAILED_LOGIN)
    expect(touchLastLogin).not.toHaveBeenCalled()
  })
})

describe('passkey removal', () => {
  it('uses the current user and canonical ID, reporting absent and foreign keys alike', async () => {
    keys.deletePasskey.mockResolvedValue({ deleted: false })
    const res = await request(app)
      .delete(BASE + '/' + KEY.id.toUpperCase())
      .set('Authorization', session())

    expect(res.status).toBe(404)
    expect(keys.deletePasskey).toHaveBeenCalledTimes(1)
    expect(keys.deletePasskey).toHaveBeenCalledWith(USER.id, KEY.id, true)
  })

  it('rejects invalid IDs', async () => {
    expect(
      (
        await request(app)
          .delete(BASE + '/invalid')
          .set('Authorization', session())
      ).status
    ).toBe(400)
    expect(keys.deletePasskey).not.toHaveBeenCalled()
  })

  it('refuses to remove the only sign-in method when passwords are disabled and Google excludes the account', async () => {
    keys.getPasskeyAccount.mockResolvedValue({ ...USER, hasPassword: true, hasGoogle: true })
    getAuthMethods.mockResolvedValue({ passkey: true, password: false, google: true })
    getGoogleClientId.mockResolvedValue('client')
    getAllowedDomains.mockResolvedValue(['other.org'])
    keys.deletePasskey.mockResolvedValue({ lastPasskey: true })

    const res = await request(app).delete(DELETE_PATH).set('Authorization', session())
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/only sign-in method/)
    expect(keys.deletePasskey).toHaveBeenCalledTimes(1)
    expect(keys.deletePasskey).toHaveBeenCalledWith(USER.id, KEY.id, false)
  })

  it.each([
    [{ ...ADMIN, hasPassword: true }, true],
    [{ ...USER, hasPassword: true }, false],
    [{ ...USER, hasGoogle: true }, true],
  ])('checks actual fallback access for %o', async (account, allowed) => {
    keys.getPasskeyAccount.mockResolvedValue(account)
    getAuthMethods.mockResolvedValue({ passkey: true, password: false, google: true })
    getGoogleClientId.mockResolvedValue('client')
    getAllowedDomains.mockResolvedValue(['example.org'])

    const res = await request(app).delete(DELETE_PATH).set('Authorization', session(account))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
    expect(keys.deletePasskey).toHaveBeenCalledTimes(1)
    expect(keys.deletePasskey).toHaveBeenCalledWith(account.id, KEY.id, allowed)
  })
})

describe('passkey route errors', () => {
  it.each([
    ['post', LOGIN_OPTIONS, keys.saveChallenge, {}],
    ['post', LOGIN_VERIFY, keys.recordPasskeyUse, { credential: assertionFixture() }],
    ['get', BASE, keys.listPasskeys, {}],
    ['post', REGISTER_OPTIONS, keys.getPasskeyAccount, {}],
    ['post', REGISTER_VERIFY, keys.createPasskey, { name: KEY.name, credential: registrationFixture() }],
    ['delete', DELETE_PATH, keys.deletePasskey, {}],
    ['post', LOGIN_OPTIONS, getAuthMethods, {}],
  ])('keeps database details out of %s %s and logs', async (method, path, operation, body) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const cause = Object.assign(new Error('sensitive database detail'), { code: '23505' })
    operation.mockRejectedValue(new Error('sensitive query', { cause }))
    const res = await request(app)[method](path).set('Origin', ORIGIN).set('Authorization', session()).send(body)

    expect(res.status).toBe(500)
    expect(res.body.error).toMatch(/^Failed to/)
    expect(JSON.stringify(res.body)).not.toContain('sensitive query')
    expect(log).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith(res.body.error.replace(/\.$/, ':'), expect.any(Error))
    const logged = log.mock.calls[0][1]
    expect(logged.code).toBe('23505')
    expect(logged.stack).toContain('passkeys.js')
    expect(logged.stack).not.toContain('sensitive')
    expect(logged.cause).toBeUndefined()
    log.mockRestore()
  })
})
