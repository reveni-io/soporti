import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

const ORIGIN = 'https://soporti.test'
const RP_ID = 'soporti.test'
const CREDENTIAL = randomBytes(32)
const ID = CREDENTIAL.toString('base64url')
const CHALLENGE = randomBytes(32).toString('base64url')
const KEY_PAIR = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })

export const passkeyAccountFixture = {
  id: 7,
  name: 'Ada',
  email: 'ada@example.org',
  role: 'user',
  picture: null,
  passkeyHandle: 'b1911a65-e989-4fa1-88ef-0622135970a0',
}

export const storedPasskeyFixture = {
  id: 'a8c63d36-30de-4b45-9f34-778bc1ea6e20',
  credentialId: ID,
  publicKey: KEY_PAIR.publicKey.export({ type: 'spki', format: 'der' }),
  counter: 0,
  user: passkeyAccountFixture,
}

function sha256(value) {
  return createHash('sha256').update(value).digest()
}

function authenticatorData(rpId, flags, counter) {
  const header = Buffer.alloc(37)
  sha256(rpId).copy(header)
  header.writeUInt8(flags, 32)
  header.writeUInt32BE(counter, 33)

  return header
}

function credentialPublicKey(publicKey) {
  const { kty, x, y, n, e } = publicKey.export({ format: 'jwk' })
  if (kty === 'RSA') {
    return Buffer.concat([
      Buffer.from('a401030339010020590100', 'hex'),
      Buffer.from(n, 'base64url'),
      Buffer.from('2143', 'hex'),
      Buffer.from(e, 'base64url'),
    ])
  }

  return Buffer.concat([
    Buffer.from('a5010203262001215820', 'hex'),
    Buffer.from(x, 'base64url'),
    Buffer.from('225820', 'hex'),
    Buffer.from(y, 'base64url'),
  ])
}

export function registrationFixture({
  challenge = CHALLENGE,
  flags = 0x45,
  rpId = RP_ID,
  clientData,
  publicKey = KEY_PAIR.publicKey,
} = {}) {
  const authData = Buffer.concat([
    authenticatorData(rpId, flags, 0),
    Buffer.alloc(16),
    Buffer.from([0, CREDENTIAL.length]),
    CREDENTIAL,
    credentialPublicKey(publicKey),
  ])
  const json = JSON.stringify({ type: 'webauthn.create', origin: ORIGIN, challenge, ...clientData })

  return {
    type: 'public-key',
    id: ID,
    rawId: ID,
    clientExtensionResults: { credProps: { rk: true } },
    response: {
      clientDataJSON: Buffer.from(json).toString('base64url'),
      authenticatorData: authData.toString('base64url'),
      publicKeyAlgorithm: publicKey.asymmetricKeyType === 'rsa' ? -257 : -7,
      publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
    },
  }
}

export function assertionFixture({
  challenge = CHALLENGE,
  flags = 0x05,
  rpId = RP_ID,
  counter = 1,
  clientData,
  privateKey = KEY_PAIR.privateKey,
} = {}) {
  const json = JSON.stringify({ type: 'webauthn.get', origin: ORIGIN, challenge, crossOrigin: false, ...clientData })
  const authData = authenticatorData(rpId, flags, counter)
  const signature = sign('sha256', Buffer.concat([authData, sha256(json)]), privateKey)

  return {
    type: 'public-key',
    id: ID,
    rawId: ID,
    response: {
      clientDataJSON: Buffer.from(json).toString('base64url'),
      authenticatorData: authData.toString('base64url'),
      signature: signature.toString('base64url'),
      userHandle: Buffer.from(passkeyAccountFixture.passkeyHandle).toString('base64url'),
    },
  }
}
