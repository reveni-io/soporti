import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { requestJson, withoutEmptyValues } = await import('./http.js')

const mockFetch = vi.fn()

const OPTIONS = {
  vendor: 'Acme Search',
  apiKey: 'key-123',
  timeoutMs: 30_000,
  statusErrors: { 401: 'Acme rejected the key.' },
  readErrorDetail: body => body?.message ?? '',
}

function errorResponse(status, text) {
  return { ok: false, status, text: async () => text }
}

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('withoutEmptyValues', () => {
  it('drops null, undefined and empty lists but keeps false and zero', () => {
    expect(withoutEmptyValues({ a: 'x', b: null, c: undefined, d: [], e: ['y'], f: false, g: 0 })).toEqual({
      a: 'x',
      e: ['y'],
      f: false,
      g: 0,
    })
  })
})

describe('requestJson', () => {
  it('posts the body without empty values, with the bearer key, and returns the JSON', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ answer: 42 }) })

    const data = await requestJson('https://api.example.com/search', { ...OPTIONS, body: { q: 'x', filter: null } })

    expect(data).toEqual({ answer: 42 })
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe('https://api.example.com/search')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Authorization: 'Bearer key-123', 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body)).toEqual({ q: 'x' })
  })

  it('sends a GET without a body when there is none', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'completed' }) })

    await requestJson('https://api.example.com/jobs/1', OPTIONS)

    expect(mockFetch.mock.calls[0][1].method).toBe('GET')
    expect(mockFetch.mock.calls[0][1].body).toBeUndefined()
  })

  it('uses the message the vendor module gives for a known status', async () => {
    mockFetch.mockResolvedValue(errorResponse(401, '{"message":"bad key"}'))

    await expect(requestJson('https://api.example.com/search', { ...OPTIONS, body: {} })).rejects.toThrow(
      'Acme rejected the key.'
    )
  })

  it('reads the detail of any other failure from the body', async () => {
    mockFetch.mockResolvedValue(errorResponse(400, '{"message":"query too long"}'))

    await expect(requestJson('https://api.example.com/search', { ...OPTIONS, body: {} })).rejects.toThrow(
      'Acme Search request failed (400): query too long'
    )
  })

  it('falls back to the raw body, cut short, when it carries no detail', async () => {
    mockFetch.mockResolvedValue(errorResponse(500, `<html>${'x'.repeat(1_000)}</html>`))

    const error = await requestJson('https://api.example.com/search', { ...OPTIONS, body: {} }).catch(err => err)

    expect(error.message.startsWith('Acme Search request failed (500): <html>')).toBe(true)
    expect(error.message.length).toBeLessThan(600)
  })

  it('says how long it waited when the vendor times out', async () => {
    mockFetch.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))

    await expect(requestJson('https://api.example.com/search', { ...OPTIONS, body: {} })).rejects.toThrow(
      'Acme Search did not answer within 30 seconds.'
    )
  })

  it('rethrows any other network error as it is', async () => {
    mockFetch.mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.example.com'))

    await expect(requestJson('https://api.example.com/search', { ...OPTIONS, body: {} })).rejects.toThrow(
      'getaddrinfo ENOTFOUND api.example.com'
    )
  })
})
