import { describe, it, expect, vi, beforeEach } from 'vitest'

const getWebSearchProvider = vi.fn()
const getWebSearchApiKey = vi.fn()
vi.mock('./settings.js', () => ({ getWebSearchProvider, getWebSearchApiKey }))

const provider = { id: 'firecrawl', searchWeb: vi.fn(), extractPages: vi.fn(), crawlSite: vi.fn() }
const getProvider = vi.fn()
vi.mock('./registry.js', () => ({ getProvider }))

const { isConfigured, searchWeb, extractPages, crawlSite } = await import('./client.js')

const SEARCH_INPUT = {
  query: 'carrier outage',
  depth: 'basic',
  topic: 'general',
  maxResults: 5,
  startDate: null,
  endDate: null,
  includeDomains: null,
  excludeDomains: null,
}

const GITHUB_TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123'

beforeEach(() => {
  vi.clearAllMocks()
  getWebSearchProvider.mockResolvedValue('firecrawl')
  getWebSearchApiKey.mockResolvedValue('fc-secret')
  getProvider.mockReturnValue(provider)
})

describe('isConfigured', () => {
  it('is true when the active provider has a key', async () => {
    expect(await isConfigured()).toBe(true)
    expect(getProvider).toHaveBeenCalledWith('firecrawl')
    expect(getWebSearchApiKey).toHaveBeenCalledWith('firecrawl')
  })

  it('is false when the active provider has no key', async () => {
    getWebSearchApiKey.mockResolvedValue(null)

    expect(await isConfigured()).toBe(false)
  })
})

describe('searchWeb', () => {
  it('searches with the active provider and its key, redacting secrets from the query', async () => {
    provider.searchWeb.mockResolvedValue({ results: [] })

    await searchWeb({ ...SEARCH_INPUT, query: `why does ${GITHUB_TOKEN} fail` })

    expect(provider.searchWeb).toHaveBeenCalledTimes(1)
    expect(provider.searchWeb).toHaveBeenCalledWith('fc-secret', { ...SEARCH_INPUT, query: 'why does [redacted] fail' })
  })

  it('cuts very long excerpts', async () => {
    provider.searchWeb.mockResolvedValue({
      results: [{ title: 'Long', url: 'https://example.com', content: 'a'.repeat(5_000), publishedDate: null }],
    })

    const { results } = await searchWeb(SEARCH_INPUT)

    expect(results[0]).toEqual({
      title: 'Long',
      url: 'https://example.com',
      content: 'a'.repeat(2_000),
      publishedDate: null,
    })
  })

  it('refuses to search when the active provider has no key', async () => {
    getWebSearchApiKey.mockResolvedValue(null)

    await expect(searchWeb(SEARCH_INPUT)).rejects.toThrow(/not configured.*Web search section/)
    expect(provider.searchWeb).not.toHaveBeenCalled()
  })
})

describe('extractPages', () => {
  it('redacts the urls and the query, and cuts a very long page with a flag', async () => {
    provider.extractPages.mockResolvedValue({
      pages: [
        { url: 'https://example.com/a', content: 'short' },
        { url: 'https://example.com/b', content: 'b'.repeat(25_000) },
      ],
      failed: [{ url: 'https://example.com/c', error: 'Page not found' }],
    })

    const result = await extractPages({
      urls: ['https://user:pass@example.com/a', 'https://example.com/b'],
      query: null,
      depth: 'basic',
    })

    expect(provider.extractPages).toHaveBeenCalledWith('fc-secret', {
      urls: ['https://[redacted]@example.com/a', 'https://example.com/b'],
      query: null,
      depth: 'basic',
    })
    expect(result).toEqual({
      pages: [
        { url: 'https://example.com/a', content: 'short', truncated: false },
        { url: 'https://example.com/b', content: 'b'.repeat(20_000), truncated: true },
      ],
      failed: [{ url: 'https://example.com/c', error: 'Page not found' }],
    })
  })
})

describe('crawlSite', () => {
  it('redacts the instructions, cuts each page shorter and keeps the partial flag', async () => {
    provider.crawlSite.mockResolvedValue({
      baseUrl: 'https://docs.example.com',
      pages: [{ url: 'https://docs.example.com/a', content: 'c'.repeat(6_000) }],
      partial: true,
    })
    const input = {
      url: 'https://docs.example.com',
      instructions: `pages mentioning ${GITHUB_TOKEN}`,
      selectPaths: null,
      maxDepth: 1,
      limit: 10,
      depth: 'basic',
    }

    const result = await crawlSite(input)

    expect(provider.crawlSite).toHaveBeenCalledWith('fc-secret', {
      ...input,
      instructions: 'pages mentioning [redacted]',
    })
    expect(result).toEqual({
      baseUrl: 'https://docs.example.com',
      pages: [{ url: 'https://docs.example.com/a', content: 'c'.repeat(5_000), truncated: true }],
      partial: true,
    })
  })
})
