import { base64UrlToBytes, bytesToBase64Url } from './base64url.js'
import {
  getPasskeyLoginOptions,
  getPasskeyRegistrationOptions,
  verifyPasskeyLogin,
  verifyPasskeyRegistration,
} from './services.js'

const CANCELLED = 'Passkey request cancelled or timed out. Please try again.'
const BROWSER_ERRORS = {
  AbortError: CANCELLED,
  NotAllowedError: CANCELLED,
  InvalidStateError: 'A passkey for this account is already saved here. Try another device or password manager.',
  SecurityError: 'Passkeys are unavailable at this address. Ask an admin to check the web app URL.',
  NotSupportedError: 'This device cannot create this type of passkey. Try another device or password manager.',
}

export function supportsPasskeys() {
  return Boolean(window.isSecureContext && window.PublicKeyCredential && navigator.credentials?.get)
}

export function canRegisterPasskeys() {
  if (!supportsPasskeys() || !navigator.credentials.create) return false

  const response = window.AuthenticatorAttestationResponse?.prototype
  return Boolean(
    PublicKeyCredential.prototype?.toJSON ||
    (response?.getPublicKey && response.getPublicKeyAlgorithm && response.getAuthenticatorData)
  )
}

function withBinaryId(value) {
  return { ...value, id: base64UrlToBytes(value.id) }
}

function creationOptions(options) {
  if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(options)

  return {
    ...options,
    challenge: base64UrlToBytes(options.challenge),
    user: withBinaryId(options.user),
    excludeCredentials: options.excludeCredentials.map(withBinaryId),
  }
}

function requestOptions(options) {
  if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(options)

  return {
    ...options,
    challenge: base64UrlToBytes(options.challenge),
    allowCredentials: options.allowCredentials.map(withBinaryId),
  }
}

function responseFields(response) {
  if (response.signature) {
    return {
      authenticatorData: bytesToBase64Url(response.authenticatorData),
      signature: bytesToBase64Url(response.signature),
      userHandle: response.userHandle && bytesToBase64Url(response.userHandle),
    }
  }

  return {
    authenticatorData: bytesToBase64Url(response.getAuthenticatorData()),
    publicKeyAlgorithm: response.getPublicKeyAlgorithm(),
    publicKey: bytesToBase64Url(response.getPublicKey()),
  }
}

function serializeCredential(credential) {
  if (credential.toJSON) return credential.toJSON()

  const { id, rawId, type, response } = credential
  return {
    id,
    rawId: bytesToBase64Url(rawId),
    type,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: { clientDataJSON: bytesToBase64Url(response.clientDataJSON), ...responseFields(response) },
  }
}

async function readCredential(prompt) {
  try {
    const credential = await prompt()
    if (credential) return serializeCredential(credential)
  } catch (err) {
    throw new Error(BROWSER_ERRORS[err.name] ?? 'Your device could not use this passkey. Please try again.')
  }

  throw new Error(CANCELLED)
}

export async function signInWithPasskey() {
  const { options } = await getPasskeyLoginOptions()
  const credential = await readCredential(() => {
    return navigator.credentials.get({ publicKey: requestOptions(options) })
  })

  return verifyPasskeyLogin(credential)
}

export async function registerPasskey(token, name, signal) {
  const { options } = await getPasskeyRegistrationOptions(token, signal)
  const credential = await readCredential(() => {
    return navigator.credentials.create({ publicKey: creationOptions(options), signal })
  })

  signal.throwIfAborted()
  return verifyPasskeyRegistration(token, name, credential)
}
