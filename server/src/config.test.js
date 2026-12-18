import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('passkeyOrigin', () => {
  it.each([
    ['https://Soporti.example.com:8443/', 'https://soporti.example.com:8443'],
    ['https://soporti.example.com/app', 'https://soporti.example.com'],
    ['http://localhost:5173', 'http://localhost:5173'],
    ['http://soporti.example.com', null],
    ['https://*.example.com', null],
    ['https://admin@example.com', null],
    ['https://127.0.0.1:8443', null],
    ['https://[::1]', null],
    ['file:///var/www', null],
    ['not a url', null],
  ])('resolves the trusted web origin for %s', async (url, expected) => {
    vi.stubEnv('PUBLIC_URL', url)
    const { default: config } = await import('./config.js')

    expect(config.security.passkeyOrigin).toBe(expected)
  })

  it('uses the Vite origin when developing locally without a public URL', async () => {
    vi.stubEnv('PUBLIC_URL', '')
    const { default: config } = await import('./config.js')

    expect(config.security.passkeyOrigin).toBe('http://localhost:5173')
  })

  it('does not fall back to a local or CORS origin in production', async () => {
    vi.stubEnv('PUBLIC_URL', '')
    vi.stubEnv('CORS_ORIGIN', 'https://other.example.com')
    vi.stubEnv('NODE_ENV', 'production')
    const { default: config } = await import('./config.js')

    expect(config.security.passkeyOrigin).toBeNull()
  })
})
