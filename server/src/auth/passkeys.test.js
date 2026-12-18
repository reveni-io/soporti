import { createPublicKey, generateKeyPairSync, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  assertionFixture,
  passkeyAccountFixture,
  registrationFixture,
  storedPasskeyFixture,
} from '../__fixtures__/passkeys.js'
import { loginOptions, parseAssertion, parseRegistration, registrationOptions, verifyAssertion } from './passkeys.js'

const ORIGIN = 'https://soporti.test'

describe('registrationOptions', () => {
  it('requests a discoverable verified credential with an opaque stable handle and excludes existing IDs', () => {
    const options = registrationOptions(ORIGIN, passkeyAccountFixture, ['previous'])
    const next = registrationOptions(ORIGIN, { ...passkeyAccountFixture, name: null }, [])

    expect(options).toMatchObject({
      rp: { name: 'Soporti', id: 'soporti.test' },
      user: { name: 'ada@example.org', displayName: 'Ada' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      attestation: 'none',
      excludeCredentials: [{ type: 'public-key', id: 'previous' }],
    })
    expect(Buffer.from(options.user.id, 'base64url').toString()).toBe(passkeyAccountFixture.passkeyHandle)
    expect(next.user.id).toBe(options.user.id)
    expect(next.user.displayName).toBe('ada@example.org')
    expect(next.challenge).not.toBe(options.challenge)
  })
})

describe('loginOptions', () => {
  it('uses a fresh 32-byte challenge, the exact RP hostname and no list of account IDs', () => {
    const options = loginOptions('https://app.example.org:8443')

    expect(options).toMatchObject({ rpId: 'app.example.org', userVerification: 'required', allowCredentials: [] })
    expect(Buffer.from(options.challenge, 'base64url')).toHaveLength(32)
    expect(loginOptions('https://app.example.org:8443').challenge).not.toBe(options.challenge)
  })
})

describe('parseRegistration', () => {
  it('extracts the public key and device counter from a valid creation response', () => {
    const challenge = randomBytes(32).toString('base64url')
    const credential = registrationFixture({ challenge })

    expect(parseRegistration(credential, ORIGIN)).toEqual({
      challenge,
      publicKey: storedPasskeyFixture.publicKey,
      counter: 0,
      credentialId: storedPasskeyFixture.credentialId,
    })
  })

  it.each([
    ['a different origin', { clientData: { origin: 'https://other.test' } }],
    ['a different RP ID', { rpId: 'other.test' }],
    ['a login challenge type', { clientData: { type: 'webauthn.get' } }],
    ['a missing attested credential flag', { flags: 0x05 }],
    ['a missing verification flag', { flags: 0x41 }],
    ['a missing presence flag', { flags: 0x44 }],
  ])('rejects %s', (_description, options) => {
    expect(parseRegistration(registrationFixture(options), ORIGIN)).toBeNull()
  })

  it('requires a discoverable key and matching credential ID bytes', () => {
    const credential = registrationFixture()
    const otherId = randomBytes(32).toString('base64url')
    expect(parseRegistration({ ...credential, id: otherId, rawId: otherId }, ORIGIN)).toBeNull()

    credential.clientExtensionResults.credProps.rk = false
    expect(parseRegistration(credential, ORIGIN)).toBeNull()
  })

  it('rejects truncated credential data or an inconsistent ID length', () => {
    const credential = registrationFixture()
    const bytes = Buffer.from(credential.response.authenticatorData, 'base64url')
    credential.response.authenticatorData = bytes.subarray(0, 53).toString('base64url')
    expect(parseRegistration(credential, ORIGIN)).toBeNull()

    bytes.writeUInt16BE(0, 53)
    credential.response.authenticatorData = bytes.toString('base64url')
    expect(parseRegistration(credential, ORIGIN)).toBeNull()
  })

  it.each([
    { publicKey: 'invalid' },
    { publicKey: 'YQ' },
    { publicKey: undefined },
    { publicKeyAlgorithm: -257 },
    { publicKeyAlgorithm: -8 },
    { authenticatorData: 'YQ' },
    { authenticatorData: null },
  ])('rejects a bad registration field %o', fields => {
    const credential = registrationFixture()
    Object.assign(credential.response, fields)

    expect(parseRegistration(credential, ORIGIN)).toBeNull()
  })

  it('rejects a key on the wrong curve', () => {
    const credential = registrationFixture()
    const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
    credential.response.publicKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url')

    expect(parseRegistration(credential, ORIGIN)).toBeNull()
  })

  it('rejects trailing bytes after a public key', () => {
    const credential = registrationFixture()
    credential.response.publicKey = Buffer.concat([storedPasskeyFixture.publicKey, Buffer.alloc(1)]).toString(
      'base64url'
    )

    expect(parseRegistration(credential, ORIGIN)).toBeNull()
  })

  it('rejects an RSA public key one bit below the minimum modulus length', () => {
    const modulus = Buffer.alloc(256, 0xff)
    modulus[0] = 0x7f
    const publicKey = createPublicKey({
      format: 'jwk',
      key: { kty: 'RSA', n: modulus.toString('base64url'), e: 'AQAB' },
    })

    expect(publicKey.asymmetricKeyDetails.modulusLength).toBe(2047)
    expect(parseRegistration(registrationFixture({ publicKey }), ORIGIN)).toBeNull()
  })
})

describe('parseAssertion', () => {
  it.each([
    ['wrong scheme', { clientData: { origin: 'http://soporti.test' } }],
    ['wrong port', { clientData: { origin: 'https://soporti.test:8443' } }],
    ['wrong subdomain', { clientData: { origin: 'https://app.soporti.test' } }],
    ['wrong RP ID', { rpId: 'test' }],
    ['wrong ceremony', { clientData: { type: 'webauthn.create' } }],
    ['cross-origin frame', { clientData: { crossOrigin: true } }],
    ['unexpected top origin', { clientData: { topOrigin: 'https://example.org' } }],
    ['short challenge', { challenge: 'YQ' }],
    ['missing user presence', { flags: 0x04 }],
    ['missing user verification', { flags: 0x01 }],
    ['inconsistent backup flags', { flags: 0x15 }],
    ['attested key material', { flags: 0x45 }],
    ['missing extensions', { flags: 0x85 }],
  ])('refuses a signed assertion with %s', (_description, options) => {
    expect(parseAssertion(assertionFixture(options), ORIGIN)).toBeNull()
  })

  it.each([
    { signature: '' },
    { signature: [] },
    { userHandle: null },
    { userHandle: undefined },
    { userHandle: 'invalid!' },
    { userHandle: 'A'.repeat(88) },
    { clientDataJSON: 'bm90IGpzb24' },
    { clientDataJSON: 'A'.repeat(12000) },
    { clientDataJSON: 'non-canonical!*' },
  ])('rejects missing or malformed data %o', fields => {
    const credential = assertionFixture()
    Object.assign(credential.response, fields)

    expect(parseAssertion(credential, ORIGIN)).toBeNull()
  })

  it('checks the credential type, ID and maximum length', () => {
    const credential = assertionFixture()
    const longId = randomBytes(1024).toString('base64url')

    expect(parseAssertion({ ...credential, type: 'password' }, ORIGIN)).toBeNull()
    expect(parseAssertion({ ...credential, id: 'other' }, ORIGIN)).toBeNull()
    expect(parseAssertion({ ...credential, id: longId, rawId: longId }, ORIGIN)).toBeNull()
  })
})

describe('verifyAssertion', () => {
  it('verifies an ES256 signature with a matching account and an advancing unsigned counter', () => {
    const credential = assertionFixture({ counter: 4294967295 })
    const assertion = parseAssertion(credential, ORIGIN)
    expect(assertion.counter).toBe(4294967295)
    expect(verifyAssertion(assertion, storedPasskeyFixture)).toBe(true)
  })

  it('supports synced passkeys whose counters stay at zero', () => {
    const assertion = parseAssertion(assertionFixture({ flags: 0x1d, counter: 0 }), ORIGIN)
    expect(verifyAssertion(assertion, storedPasskeyFixture)).toBe(true)
  })

  it('verifies RS256 signatures and rejects a different private key', () => {
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' })
    const registration = registrationFixture({ publicKey: keys.publicKey })
    const stored = { ...storedPasskeyFixture, ...parseRegistration(registration, ORIGIN) }

    expect(stored.publicKey).toEqual(publicKey)
    const credential = assertionFixture({ privateKey: keys.privateKey })
    const assertion = parseAssertion(credential, ORIGIN)
    expect(verifyAssertion(assertion, stored)).toBe(true)
    expect(verifyAssertion(assertion, storedPasskeyFixture)).toBe(false)
  })

  it.each([0, 1, 2])('rejects a stalled or regressed counter of %s', counter => {
    const assertion = parseAssertion(assertionFixture({ counter }), ORIGIN)
    expect(verifyAssertion(assertion, { ...storedPasskeyFixture, counter: 2 })).toBe(false)
  })

  it('checks the user handle, credential ID and signature over both original byte sequences', () => {
    const assertion = parseAssertion(assertionFixture(), ORIGIN)

    expect(verifyAssertion({ ...assertion, userHandle: 'other' }, storedPasskeyFixture)).toBe(false)
    expect(verifyAssertion({ ...assertion, credentialId: 'other' }, storedPasskeyFixture)).toBe(false)
    expect(verifyAssertion({ ...assertion, signature: Buffer.alloc(64) }, storedPasskeyFixture)).toBe(false)
    expect(verifyAssertion({ ...assertion, clientData: Buffer.from('{}') }, storedPasskeyFixture)).toBe(false)
    expect(verifyAssertion({ ...assertion, authData: Buffer.alloc(37) }, storedPasskeyFixture)).toBe(false)
  })
})
