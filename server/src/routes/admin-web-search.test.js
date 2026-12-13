import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const getWebSearchProvider = vi.fn()
const setWebSearchProvider = vi.fn()
const getWebSearchApiKey = vi.fn()
const setWebSearchApiKey = vi.fn()
vi.mock('../web-search/settings.js', () => ({
  getWebSearchProvider,
  setWebSearchProvider,
  getWebSearchApiKey,
  setWebSearchApiKey,
}))

const { default: adminWebSearchRouter } = await import('./admin-web-search.js')

const app = express()
app.use(express.json())
app.use('/api/admin/config/web-search', adminWebSearchRouter)

const STORED_KEYS = { tavily: 'tvly-secret', firecrawl: null }

beforeEach(() => {
  vi.clearAllMocks()
  getWebSearchProvider.mockResolvedValue('firecrawl')
  getWebSearchApiKey.mockImplementation(async providerId => STORED_KEYS[providerId])
  setWebSearchProvider.mockResolvedValue()
  setWebSearchApiKey.mockResolvedValue()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /api/admin/config/web-search', () => {
  it('reports the active provider and which providers have a key, without returning any key', async () => {
    const res = await request(app).get('/api/admin/config/web-search')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      provider: 'firecrawl',
      providers: [
        { id: 'tavily', label: 'Tavily', apiKeyConfigured: true },
        { id: 'firecrawl', label: 'Firecrawl', apiKeyConfigured: false },
      ],
    })
    expect(JSON.stringify(res.body)).not.toContain('tvly-secret')
  })

  it('falls back to Tavily when no provider was picked', async () => {
    getWebSearchProvider.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/web-search')

    expect(res.body.provider).toBe('tavily')
  })

  it('answers 500 with a generic message when the settings cannot be read', async () => {
    getWebSearchProvider.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/admin/config/web-search')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the web search settings.' })
  })
})

describe('PUT /api/admin/config/web-search/provider', () => {
  it('stores the provider', async () => {
    const res = await request(app).put('/api/admin/config/web-search/provider').send({ provider: 'tavily' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: 'tavily' })
    expect(setWebSearchProvider).toHaveBeenCalledTimes(1)
    expect(setWebSearchProvider).toHaveBeenCalledWith('tavily')
  })

  it.each([[{}], [{ provider: 'bing' }], [{ provider: 3 }]])('refuses %j', async body => {
    const res = await request(app).put('/api/admin/config/web-search/provider').send(body)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'That is not a supported web search provider.' })
    expect(setWebSearchProvider).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the provider cannot be saved', async () => {
    setWebSearchProvider.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).put('/api/admin/config/web-search/provider').send({ provider: 'tavily' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the web search provider.' })
  })
})

describe('PUT /api/admin/config/web-search/providers/:provider/api-key', () => {
  it('stores the trimmed key under its provider', async () => {
    const res = await request(app)
      .put('/api/admin/config/web-search/providers/firecrawl/api-key')
      .send({ apiKey: '  fc-new  ' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: true })
    expect(setWebSearchApiKey).toHaveBeenCalledTimes(1)
    expect(setWebSearchApiKey).toHaveBeenCalledWith('firecrawl', 'fc-new')
  })

  it('clears the key when it is empty', async () => {
    const res = await request(app).put('/api/admin/config/web-search/providers/tavily/api-key').send({ apiKey: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ apiKeyConfigured: false })
    expect(setWebSearchApiKey).toHaveBeenCalledWith('tavily', '')
  })

  it('answers 404 for a provider that does not exist', async () => {
    const res = await request(app).put('/api/admin/config/web-search/providers/bing/api-key').send({ apiKey: 'x' })

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Web search provider not found.' })
    expect(setWebSearchApiKey).not.toHaveBeenCalled()
  })

  it.each([
    [{}, '"apiKey" must be a string (empty to clear it).'],
    [{ apiKey: 42 }, '"apiKey" must be a string (empty to clear it).'],
    [{ apiKey: 'key with spaces' }, 'That does not look like a valid API key.'],
    [{ apiKey: `fc-${'x'.repeat(300)}` }, 'That does not look like a valid API key.'],
  ])('refuses %j', async (body, error) => {
    const res = await request(app).put('/api/admin/config/web-search/providers/tavily/api-key').send(body)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error })
    expect(setWebSearchApiKey).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the key cannot be saved', async () => {
    setWebSearchApiKey.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).put('/api/admin/config/web-search/providers/tavily/api-key').send({ apiKey: 'x' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the API key.' })
  })
})
