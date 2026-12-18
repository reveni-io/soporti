import { vi } from 'vitest'

export function stubPasskeyBrowser() {
  const credentials = { create: vi.fn(), get: vi.fn() }
  const api = {
    parseCreationOptionsFromJSON: vi.fn(options => ({ ...options, parsed: 'creation' })),
    parseRequestOptionsFromJSON: vi.fn(options => ({ ...options, parsed: 'request' })),
    prototype: { toJSON: vi.fn() },
  }

  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('PublicKeyCredential', api)
  Object.defineProperty(navigator, 'credentials', { value: credentials, configurable: true })

  return credentials
}

export function restorePasskeyBrowser() {
  vi.unstubAllGlobals()
  delete navigator.credentials
}
