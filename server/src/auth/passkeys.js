import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { PASSKEY_CHALLENGE_TTL_MS } from '../constants.js'

const CHALLENGE_BYTES = 32
const MAX_CREDENTIAL_ID_BYTES = 1023
const MAX_USER_HANDLE_BYTES = 64
const MAX_DATA_BYTES = 8192
const MAX_KEY_BYTES = 1024
const MAX_SIGNATURE_BYTES = 512
const ES256 = -7
const RS256 = -257
const MIN_RSA_BITS = 2048
const MAX_RSA_BITS = 4096
const MAX_RSA_EXPONENT = 0xffffffffn
const PUBLIC_KEY = 'public-key'
const CREATE = 'webauthn.create'
const GET = 'webauthn.get'
const RP_HASH_BYTES = 32
const FLAGS_OFFSET = RP_HASH_BYTES
const COUNTER_OFFSET = FLAGS_OFFSET + 1
const HEADER_BYTES = COUNTER_OFFSET + 4
const AAGUID_BYTES = 16
const ID_LENGTH_OFFSET = HEADER_BYTES + AAGUID_BYTES
const ID_OFFSET = ID_LENGTH_OFFSET + 2
const USER_PRESENT = 0x01
const USER_VERIFIED = 0x04
const BACKUP_ELIGIBLE = 0x08
const BACKED_UP = 0x10
const ATTESTED_CREDENTIAL = 0x40
const EXTENSIONS = 0x80

function sha256(data) {
  return createHash('sha256').update(data).digest()
}

function userHandle(account) {
  return Buffer.from(account.passkeyHandle).toString('base64url')
}

function challengeOptions() {
  return { challenge: randomBytes(CHALLENGE_BYTES).toString('base64url'), timeout: PASSKEY_CHALLENGE_TTL_MS }
}

export function registrationOptions(origin, account, credentialIds) {
  return {
    ...challengeOptions(),
    rp: { id: new URL(origin).hostname, name: 'Soporti' },
    user: { id: userHandle(account), name: account.email, displayName: account.name || account.email },
    pubKeyCredParams: [ES256, RS256].map(alg => ({ type: PUBLIC_KEY, alg })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    attestation: 'none',
    extensions: { credProps: true },
    excludeCredentials: credentialIds.map(id => ({ type: PUBLIC_KEY, id })),
  }
}

export function loginOptions(origin) {
  return {
    ...challengeOptions(),
    rpId: new URL(origin).hostname,
    userVerification: 'required',
    allowCredentials: [],
  }
}

function decode(value, maxBytes) {
  if (typeof value !== 'string' || !value || value.length > Math.ceil((maxBytes * 4) / 3)) return null

  const bytes = Buffer.from(value, 'base64url')
  return bytes.toString('base64url') === value ? bytes : null
}

function parseClientData(bytes, origin, type) {
  if (!bytes) return null

  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (data?.type !== type || data.origin !== origin || data.topOrigin !== undefined) return null
    if (data.crossOrigin !== undefined && data.crossOrigin !== false) return null
    if (decode(data.challenge, CHALLENGE_BYTES)?.length !== CHALLENGE_BYTES) return null

    return data.challenge
  } catch {
    return null
  }
}

function validAuthenticatorData(bytes, origin, type) {
  if (!bytes || bytes.length < HEADER_BYTES) return false
  if (!bytes.subarray(0, RP_HASH_BYTES).equals(sha256(new URL(origin).hostname))) return false

  const flags = bytes[FLAGS_OFFSET]
  if (!(flags & USER_PRESENT) || !(flags & USER_VERIFIED)) return false
  if (flags & BACKED_UP && !(flags & BACKUP_ELIGIBLE)) return false
  if (Boolean(flags & ATTESTED_CREDENTIAL) !== (type === CREATE)) return false
  const hasExtraData = bytes.length > HEADER_BYTES
  if (type === GET && Boolean(flags & EXTENSIONS) !== hasExtraData) return false

  return true
}

function parseCredential(credential, origin, type) {
  if (credential?.type !== PUBLIC_KEY || credential.rawId !== credential.id) return null

  const id = decode(credential.id, MAX_CREDENTIAL_ID_BYTES)
  const clientData = decode(credential.response?.clientDataJSON, MAX_DATA_BYTES)
  const challenge = parseClientData(clientData, origin, type)
  if (!id || !challenge) return null

  const authData = decode(credential.response.authenticatorData, MAX_DATA_BYTES)
  if (!validAuthenticatorData(authData, origin, type)) return null

  return { id, challenge, authData, clientData, counter: authData.readUInt32BE(COUNTER_OFFSET) }
}

function validKeyAlgorithm(key, algorithm) {
  const details = key.asymmetricKeyDetails

  if (algorithm === ES256) return key.asymmetricKeyType === 'ec' && details.namedCurve === 'prime256v1'
  if (algorithm !== RS256 || key.asymmetricKeyType !== 'rsa') return false

  const { modulusLength, publicExponent } = details
  if (modulusLength < MIN_RSA_BITS || modulusLength > MAX_RSA_BITS) return false

  return publicExponent > 1n && publicExponent <= MAX_RSA_EXPONENT && publicExponent % 2n === 1n
}

function parsePublicKey(response) {
  const bytes = decode(response.publicKey, MAX_KEY_BYTES)
  if (!bytes) return null

  try {
    const key = createPublicKey({ key: bytes, format: 'der', type: 'spki' })
    if (!validKeyAlgorithm(key, response.publicKeyAlgorithm)) return null

    const der = key.export({ format: 'der', type: 'spki' })
    return der.equals(bytes) ? der : null
  } catch {
    return null
  }
}

export function parseRegistration(credential, origin) {
  const parsed = parseCredential(credential, origin, CREATE)
  if (!parsed || credential.clientExtensionResults?.credProps?.rk === false) return null

  const { id, challenge, authData, counter } = parsed
  const end = ID_OFFSET + id.length
  if (authData.length <= end || authData.readUInt16BE(ID_LENGTH_OFFSET) !== id.length) return null
  if (!authData.subarray(ID_OFFSET, end).equals(id)) return null

  const publicKey = parsePublicKey(credential.response)
  if (!publicKey) return null

  return { challenge, credentialId: credential.id, publicKey, counter }
}

export function parseAssertion(credential, origin) {
  const parsed = parseCredential(credential, origin, GET)
  if (!parsed) return null

  const { signature, userHandle } = credential.response
  const bytes = decode(signature, MAX_SIGNATURE_BYTES)
  if (!bytes || !decode(userHandle, MAX_USER_HANDLE_BYTES)) return null

  return { ...parsed, credentialId: credential.id, signature: bytes, userHandle }
}

export function verifyAssertion(assertion, passkey) {
  if (assertion.credentialId !== passkey.credentialId || assertion.userHandle !== userHandle(passkey.user)) return false
  if ((assertion.counter || passkey.counter) && assertion.counter <= passkey.counter) return false

  const signedData = Buffer.concat([assertion.authData, sha256(assertion.clientData)])
  const key = { key: passkey.publicKey, format: 'der', type: 'spki' }

  return verify('sha256', signedData, key, assertion.signature)
}
