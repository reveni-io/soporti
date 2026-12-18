import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { restorePasskeyBrowser, stubPasskeyBrowser } from '../__tests__/fake-passkeys.js'
import { canRegisterPasskeys, registerPasskey, signInWithPasskey, supportsPasskeys } from './passkeys.js'

const OPTIONS = { challenge: 'unpredictable' }
const CREDENTIAL = { id: 'public-id', response: { clientDataJSON: 'encoded' }, type: 'public-key' }
const TOKEN_HEADER = { Authorization: 'Bearer tok' }
let credentials

beforeEach(() => {
  credentials = stubPasskeyBrowser()
  global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ options: OPTIONS }) })
})
afterEach(restorePasskeyBrowser)

describe('supportsPasskeys', () => {
  it('only offers passkeys in secure contexts with compatible WebAuthn APIs', () => {
    expect(supportsPasskeys()).toBe(true)

    vi.stubGlobal('isSecureContext', false)
    expect(supportsPasskeys()).toBe(false)

    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('PublicKeyCredential', undefined)
    expect(supportsPasskeys()).toBe(false)
  })

  it('distinguishes signing in from creating credentials on older browsers', () => {
    delete PublicKeyCredential.prototype.toJSON
    vi.stubGlobal('AuthenticatorAttestationResponse', undefined)
    expect(supportsPasskeys()).toBe(true)
    expect(canRegisterPasskeys()).toBe(false)

    vi.stubGlobal('AuthenticatorAttestationResponse', {
      prototype: { getPublicKey: vi.fn(), getPublicKeyAlgorithm: vi.fn(), getAuthenticatorData: vi.fn() },
    })
    expect(canRegisterPasskeys()).toBe(true)
  })
})

describe('WebAuthn without the browser JSON helpers', () => {
  const raw = Uint8Array.from([251, 255]).buffer
  const descriptor = { type: 'public-key', id: '-_8' }
  const credential = { ...descriptor, rawId: raw, getClientExtensionResults: () => ({}) }

  beforeEach(() => {
    vi.stubGlobal('PublicKeyCredential', { prototype: {} })
    global.fetch = vi.fn()
  })

  it('decodes a sign-in challenge and encodes each signed response field', async () => {
    const options = { challenge: '-_8', allowCredentials: [], userVerification: 'required' }
    const response = {
      clientDataJSON: raw,
      signature: raw,
      authenticatorData: raw,
      userHandle: Uint8Array.of(0).buffer,
    }
    credentials.get.mockResolvedValue({ ...credential, response })
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ options }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ token: 'session' }) })

    expect(await signInWithPasskey()).toEqual({ token: 'session' })
    expect(credentials.get).toHaveBeenCalledTimes(1)
    expect(credentials.get).toHaveBeenCalledWith({ publicKey: { ...options, challenge: new Uint8Array(raw) } })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, request] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/auth/passkeys/login/verify')
    expect(JSON.parse(request.body).credential).toEqual({
      ...descriptor,
      rawId: '-_8',
      clientExtensionResults: {},
      response: { clientDataJSON: '-_8', signature: '-_8', authenticatorData: '-_8', userHandle: 'AA' },
    })
  })

  it('converts creation options and reads the public key and authenticator data from the device response', async () => {
    const options = { challenge: '-_8', excludeCredentials: [descriptor], user: { id: 'AA', name: 'Ada' } }
    const response = {
      clientDataJSON: raw,
      getAuthenticatorData: () => raw,
      getPublicKey: () => Uint8Array.of(1, 2, 3).buffer,
      getPublicKeyAlgorithm: () => -7,
    }
    credentials.create.mockResolvedValue({ ...credential, response })
    global.fetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ options }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ passkey: { name: 'Phone' } }) })

    const { signal } = new AbortController()
    expect(await registerPasskey('tok', 'Phone', signal)).toEqual({ passkey: { name: 'Phone' } })
    expect(credentials.create).toHaveBeenCalledTimes(1)
    expect(credentials.create).toHaveBeenCalledWith({
      signal,
      publicKey: {
        challenge: new Uint8Array(raw),
        excludeCredentials: [{ type: 'public-key', id: new Uint8Array(raw) }],
        user: { id: Uint8Array.of(0), name: 'Ada' },
      },
    })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, request] = global.fetch.mock.calls[1]
    expect(url).toBe('/api/auth/passkeys/register/verify')
    expect(JSON.parse(request.body).credential.response).toEqual({
      clientDataJSON: '-_8',
      authenticatorData: '-_8',
      publicKey: 'AQID',
      publicKeyAlgorithm: -7,
    })
  })
})

describe('signInWithPasskey', () => {
  it('requests an anonymous challenge and only sends the signed response to verification', async () => {
    credentials.get.mockResolvedValue({ toJSON: () => CREDENTIAL })
    const session = { token: 'session', user: { email: 'ada@example.org' } }
    global.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => session })

    expect(await signInWithPasskey()).toEqual(session)
    expect(credentials.get).toHaveBeenCalledTimes(1)
    expect(credentials.get).toHaveBeenCalledWith({ publicKey: { ...OPTIONS, parsed: 'request' } })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, '/api/auth/passkeys/login/options', { method: 'POST', headers: {} })
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/passkeys/login/verify', {
      method: 'POST',
      body: JSON.stringify({ credential: CREDENTIAL }),
      headers: { 'Content-Type': 'application/json' },
    })
  })

  it.each([
    ['AbortError', /cancelled/i],
    ['NotAllowedError', /timed out/i],
    ['SecurityError', /web app URL/i],
    ['NotSupportedError', /another device/i],
    ['UnknownError', /could not use/i],
  ])('turns a browser %s into a recoverable error', async (name, message) => {
    credentials.get.mockRejectedValue(new DOMException('internal detail', name))

    await expect(signInWithPasskey()).rejects.toThrow(message)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/passkeys/login/options', { method: 'POST', headers: {} })
  })

  it('stops before verification if the device returns no credential', async () => {
    credentials.get.mockResolvedValue(null)

    await expect(signInWithPasskey()).rejects.toThrow(/cancelled/i)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/passkeys/login/options', { method: 'POST', headers: {} })
  })
})

describe('registerPasskey', () => {
  it('uses the same account session for creation options and registration verification', async () => {
    const { signal } = new AbortController()
    credentials.create.mockResolvedValue({ toJSON: () => CREDENTIAL })
    const saved = { passkey: { id: 'new', name: 'Phone' } }
    global.fetch.mockResolvedValueOnce({ ok: true, status: 201, json: async () => saved })

    expect(await registerPasskey('tok', 'Phone', signal)).toEqual(saved)
    expect(credentials.create).toHaveBeenCalledTimes(1)
    expect(credentials.create).toHaveBeenCalledWith({ publicKey: { ...OPTIONS, parsed: 'creation' }, signal })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, '/api/auth/passkeys/register/options', {
      method: 'POST',
      headers: TOKEN_HEADER,
      signal,
    })
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/passkeys/register/verify', {
      method: 'POST',
      headers: { ...TOKEN_HEADER, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Phone', credential: CREDENTIAL }),
    })
  })

  it('does not send a response after the user closed registration', async () => {
    const controller = new AbortController()
    credentials.create.mockImplementation(async () => {
      controller.abort()
      return { toJSON: () => CREDENTIAL }
    })

    await expect(registerPasskey('tok', 'Phone', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith('/api/auth/passkeys/register/options', {
      method: 'POST',
      headers: TOKEN_HEADER,
      signal: controller.signal,
    })
  })

  it('explains how to recover when this account already has a passkey on the device', async () => {
    credentials.create.mockRejectedValue(new DOMException('internal detail', 'InvalidStateError'))

    await expect(registerPasskey('tok', 'Phone', new AbortController().signal)).rejects.toThrow(/already saved/i)
  })
})
