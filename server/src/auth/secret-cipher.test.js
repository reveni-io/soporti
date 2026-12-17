import { describe, it, expect, vi, beforeEach } from 'vitest'

const FIRST_SECRET = 'first-jwt-secret-0123456789abcdef'
const config = { jwt: { secret: FIRST_SECRET } }
vi.mock('../config.js', () => ({ default: config }))

const { encryptSecret, decryptSecret, encodeStoredSecret, decodeStoredSecret, isEncryptedSecret } =
  await import('./secret-cipher.js')

const SECRET = 'GOCSPX-client-secret-value'
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/

beforeEach(() => {
  config.jwt.secret = FIRST_SECRET
})

describe('secret-cipher', () => {
  it('round-trips a secret', () => {
    expect(decryptSecret(encryptSecret(SECRET))).toBe(SECRET)
  })

  it('writes a versioned blob that never contains the secret in clear', () => {
    const blob = encryptSecret(SECRET)
    const [version, ...parts] = blob.split(':')

    expect(version).toBe('v1')
    expect(parts).toHaveLength(3)
    parts.forEach(part => expect(part).toMatch(BASE64URL_RE))
    expect(blob).not.toContain(SECRET)
  })

  it('uses a fresh iv for every encryption', () => {
    expect(encryptSecret(SECRET)).not.toBe(encryptSecret(SECRET))
  })

  it('fails to decrypt once the JWT secret has rotated', () => {
    const blob = encryptSecret(SECRET)
    config.jwt.secret = 'rotated-jwt-secret-0123456789abcdef'

    expect(() => decryptSecret(blob)).toThrow()
  })

  it('rejects a tampered ciphertext', () => {
    const [version, iv, tag, ciphertext] = encryptSecret(SECRET).split(':')
    const bytes = Buffer.from(ciphertext, 'base64url')
    bytes[0] ^= 0xff
    const tampered = [version, iv, tag, bytes.toString('base64url')].join(':')

    expect(() => decryptSecret(tampered)).toThrow()
  })

  it('rejects a blob in an unknown format', () => {
    expect(() => decryptSecret('plain-refresh-token')).toThrow(/format/)
    expect(() => decryptSecret('v2:a:b:c')).toThrow(/format/)
    expect(() => decryptSecret('v1:a:b:c:d')).toThrow(/format/)
  })
})

describe('stored secret helpers', () => {
  it('detects the versioned format', () => {
    expect(isEncryptedSecret(encryptSecret(SECRET))).toBe(true)
    expect(isEncryptedSecret('v1:')).toBe(true)
    expect(isEncryptedSecret(SECRET)).toBe(false)
    expect(isEncryptedSecret('')).toBe(false)
    expect(isEncryptedSecret(null)).toBe(false)
    expect(isEncryptedSecret({ token: SECRET })).toBe(false)
  })

  it('encodes only non-empty strings and clears with an empty string', () => {
    const blob = encodeStoredSecret(SECRET)

    expect(blob).toMatch(/^v1:/)
    expect(decryptSecret(blob)).toBe(SECRET)
    expect(encodeStoredSecret('')).toBe('')
    expect(encodeStoredSecret(null)).toBe('')
    expect(encodeStoredSecret(42)).toBe('')
  })

  it('reads plaintext legacy values and decrypts versioned blobs', () => {
    expect(decodeStoredSecret(SECRET, 'test secret')).toBe(SECRET)
    expect(decodeStoredSecret(encryptSecret(SECRET), 'test secret')).toBe(SECRET)
    expect(decodeStoredSecret('', 'test secret')).toBe('')
    expect(decodeStoredSecret(null, 'test secret')).toBeNull()
  })

  it('logs and returns null when a stored blob cannot be decrypted', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const blob = 'v1:broken:blob:here'

    expect(decodeStoredSecret(blob, 'test secret')).toBeNull()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith('Failed to decrypt the stored test secret:', expect.any(String))
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(blob)

    consoleError.mockRestore()
  })
})
