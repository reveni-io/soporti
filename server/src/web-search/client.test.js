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

  it.each([
    ['an email address', 'order of jane.doe@example.com not delivered'],
    ['a long order or tracking number', 'parcel 3SABCD1234567 stuck'],
    ['a long number', 'shopify order 5401234567890 refund'],
    ['an international phone number', 'who calls from +34 612 345 678'],
  ])('refuses a query with %s, so customer data never reaches the provider', async (_kind, query) => {
    await expect(searchWeb({ ...SEARCH_INPUT, query })).rejects.toThrow(
      /looks like it carries customer data.*nothing was sent/
    )
    expect(provider.searchWeb).not.toHaveBeenCalled()
  })

  it.each([
    ['includeDomains', ['shopify.dev', 'jane@example.com']],
    ['excludeDomains', ['+34 612 345 678']],
  ])('refuses %s that carry customer data', async (field, domains) => {
    await expect(searchWeb({ ...SEARCH_INPUT, [field]: domains })).rejects.toThrow(
      /domain list looks like it carries customer data/
    )
    expect(provider.searchWeb).not.toHaveBeenCalled()
  })

  it('lets plain domain lists through', async () => {
    provider.searchWeb.mockResolvedValue({ results: [] })
    const input = { ...SEARCH_INPUT, includeDomains: ['shopify.dev'], excludeDomains: ['reddit.com'] }

    await searchWeb(input)

    expect(provider.searchWeb).toHaveBeenCalledTimes(1)
    expect(provider.searchWeb).toHaveBeenCalledWith('fc-secret', input)
  })

  it.each([['shopify api 2024-10 webhooks'], ['http 429 retry-after header'], ['iso 3166 country codes 2025 2026']])(
    'lets a general query through: %s',
    async query => {
      provider.searchWeb.mockResolvedValue({ results: [] })

      await searchWeb({ ...SEARCH_INPUT, query })

      expect(provider.searchWeb).toHaveBeenCalledTimes(1)
    }
  )

  it('refuses to search when the active provider has no key', async () => {
    getWebSearchApiKey.mockResolvedValue(null)

    await expect(searchWeb(SEARCH_INPUT)).rejects.toThrow(/not configured.*Web search section/)
    expect(provider.searchWeb).not.toHaveBeenCalled()
  })
})

describe('extractPages', () => {
  it('reads the urls as given and cuts a very long page with a flag', async () => {
    provider.extractPages.mockResolvedValue({
      pages: [
        { url: 'https://example.com/a', content: 'short' },
        { url: 'https://example.com/b', content: 'b'.repeat(25_000) },
      ],
      failed: [{ url: 'https://example.com/c', error: 'Page not found' }],
    })

    const result = await extractPages({
      urls: ['https://example.com/a', 'https://example.com/b'],
      query: null,
      depth: 'basic',
    })

    expect(provider.extractPages).toHaveBeenCalledTimes(1)
    expect(provider.extractPages).toHaveBeenCalledWith('fc-secret', {
      urls: ['https://example.com/a', 'https://example.com/b'],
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

  it('refuses urls that carry a credential or a token instead of rewriting them, without echoing the secret', async () => {
    const magicLink = 'https://app.example.com/login?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'

    const error = await extractPages({
      urls: ['https://admin:hunter2@status.example.com/', magicLink, 'https://example.com/ok'],
      query: null,
      depth: 'basic',
    }).catch(err => err)

    expect(error.message).toMatch(/carry a credential or a token/)
    expect(error.message).toContain('https://[redacted]@status.example.com/')
    expect(error.message).not.toContain('hunter2')
    expect(error.message).not.toContain('eyJhbGciOiJIUzI1NiJ9')
    expect(error.message).not.toContain('https://example.com/ok')
    expect(provider.extractPages).not.toHaveBeenCalled()
  })

  it('refuses a query that carries customer data', async () => {
    await expect(
      extractPages({ urls: ['https://example.com'], query: 'refund of jane@example.com', depth: 'basic' })
    ).rejects.toThrow(/looks like it carries customer data/)
    expect(provider.extractPages).not.toHaveBeenCalled()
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

  it('refuses to start from a url that carries a credential', async () => {
    await expect(
      crawlSite({
        url: 'https://admin:hunter2@docs.example.com',
        instructions: null,
        selectPaths: null,
        maxDepth: 1,
        limit: 10,
        depth: 'basic',
      })
    ).rejects.toThrow('https://[redacted]@docs.example.com')
    expect(provider.crawlSite).not.toHaveBeenCalled()
  })

  it('refuses path patterns that carry customer data', async () => {
    await expect(
      crawlSite({
        url: 'https://docs.example.com',
        instructions: null,
        selectPaths: ['/docs/.*', '/orders/5401234567890'],
        maxDepth: 1,
        limit: 10,
        depth: 'basic',
      })
    ).rejects.toThrow(/path list looks like it carries customer data/)
    expect(provider.crawlSite).not.toHaveBeenCalled()
  })

  it('refuses instructions that carry customer data', async () => {
    await expect(
      crawlSite({
        url: 'https://docs.example.com',
        instructions: 'pages that mention +34 612 345 678',
        selectPaths: null,
        maxDepth: 1,
        limit: 10,
        depth: 'basic',
      })
    ).rejects.toThrow(/instructions looks like it carries customer data/)
    expect(provider.crawlSite).not.toHaveBeenCalled()
  })
})
