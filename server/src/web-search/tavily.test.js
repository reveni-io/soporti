import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { searchWeb, extractPages, crawlSite, id, label } = await import('./tavily.js')

const mockFetch = vi.fn()

const SEARCH_INPUT = {
  query: 'sendcloud webhook retries',
  depth: 'basic',
  topic: 'general',
  maxResults: 5,
  startDate: null,
  endDate: null,
  includeDomains: null,
  excludeDomains: null,
}

function okResponse(data) {
  return { ok: true, status: 200, json: async () => data }
}

function errorResponse(status, body) {
  return { ok: false, status, text: async () => body }
}

function sentBody() {
  return JSON.parse(mockFetch.mock.calls[0][1].body)
}

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('tavily provider', () => {
  it('is registered as Tavily', () => {
    expect({ id, label }).toEqual({ id: 'tavily', label: 'Tavily' })
  })
})

describe('searchWeb', () => {
  it('posts the search with the key and returns title, url, excerpt and date', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        results: [
          {
            title: 'Webhooks',
            url: 'https://docs.sendcloud.com/webhooks',
            content: 'Sendcloud retries a failed webhook five times.',
            score: 0.91,
            published_date: '2026-11-02',
          },
          { title: 'Changelog', url: 'https://docs.sendcloud.com/changelog', score: 0.4 },
        ],
      })
    )

    const result = await searchWeb('tvly-secret', SEARCH_INPUT)

    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toBe('https://api.tavily.com/search')
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tvly-secret')
    expect(sentBody()).toEqual({
      query: 'sendcloud webhook retries',
      search_depth: 'basic',
      topic: 'general',
      max_results: 5,
    })
    expect(result).toEqual({
      results: [
        {
          title: 'Webhooks',
          url: 'https://docs.sendcloud.com/webhooks',
          content: 'Sendcloud retries a failed webhook five times.',
          publishedDate: '2026-11-02',
        },
        { title: 'Changelog', url: 'https://docs.sendcloud.com/changelog', content: '', publishedDate: null },
      ],
    })
  })

  it('maps the date range and the domain filters to the API names', async () => {
    mockFetch.mockResolvedValue(okResponse({}))

    const result = await searchWeb('tvly-secret', {
      ...SEARCH_INPUT,
      depth: 'advanced',
      topic: 'news',
      startDate: '2026-12-01',
      endDate: '2026-12-12',
      includeDomains: ['status.sendcloud.com'],
      excludeDomains: ['reddit.com'],
    })

    expect(sentBody()).toEqual({
      query: 'sendcloud webhook retries',
      search_depth: 'advanced',
      topic: 'news',
      max_results: 5,
      start_date: '2026-12-01',
      end_date: '2026-12-12',
      include_domains: ['status.sendcloud.com'],
      exclude_domains: ['reddit.com'],
    })
    expect(result).toEqual({ results: [] })
  })
})

describe('extractPages', () => {
  it('reads the pages as markdown and reports the ones that failed', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        results: [{ url: 'https://example.com/a', raw_content: '# Title\n\nBody' }, { url: 'https://example.com/c' }],
        failed_results: [{ url: 'https://example.com/b', error: 'Page not found' }],
      })
    )

    const result = await extractPages('tvly-secret', {
      urls: ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'],
      query: 'refund window',
      depth: 'advanced',
    })

    expect(mockFetch.mock.calls[0][0]).toBe('https://api.tavily.com/extract')
    expect(sentBody()).toEqual({
      urls: ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'],
      query: 'refund window',
      extract_depth: 'advanced',
      format: 'markdown',
    })
    expect(result).toEqual({
      pages: [
        { url: 'https://example.com/a', content: '# Title\n\nBody' },
        { url: 'https://example.com/c', content: '' },
      ],
      failed: [{ url: 'https://example.com/b', error: 'Page not found' }],
    })
  })

  it('returns nothing when Tavily sends no lists', async () => {
    mockFetch.mockResolvedValue(okResponse({}))

    expect(await extractPages('tvly-secret', { urls: ['https://example.com'], query: null, depth: 'basic' })).toEqual({
      pages: [],
      failed: [],
    })
  })
})

describe('crawlSite', () => {
  it('crawls the site without leaving it and reports the crawl as complete', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        base_url: 'https://docs.example.com',
        results: [{ url: 'https://docs.example.com/a', raw_content: 'page a' }],
      })
    )

    const result = await crawlSite('tvly-secret', {
      url: 'https://docs.example.com',
      instructions: 'pages about webhooks',
      selectPaths: ['/docs/.*'],
      maxDepth: 2,
      limit: 10,
      depth: 'basic',
    })

    expect(mockFetch.mock.calls[0][0]).toBe('https://api.tavily.com/crawl')
    expect(sentBody()).toEqual({
      url: 'https://docs.example.com',
      instructions: 'pages about webhooks',
      select_paths: ['/docs/.*'],
      max_depth: 2,
      limit: 10,
      allow_external: false,
      extract_depth: 'basic',
      format: 'markdown',
      timeout: 60,
    })
    expect(result).toEqual({
      baseUrl: 'https://docs.example.com',
      pages: [{ url: 'https://docs.example.com/a', content: 'page a' }],
      partial: false,
    })
  })

  it('returns no pages when the crawl reached none', async () => {
    mockFetch.mockResolvedValue(okResponse({ base_url: 'https://docs.example.com' }))

    const result = await crawlSite('tvly-secret', {
      url: 'https://docs.example.com',
      instructions: null,
      selectPaths: null,
      maxDepth: 1,
      limit: 5,
      depth: 'basic',
    })

    expect(result.pages).toEqual([])
  })
})

describe('failures', () => {
  it.each([
    [401, /Tavily rejected the API key/],
    [429, /rate limiting/],
    [432, /used up its credits/],
    [433, /spending limit/],
  ])('explains a %i from Tavily', async (status, message) => {
    mockFetch.mockResolvedValue(errorResponse(status, '{"detail":{"error":"raw"}}'))

    await expect(searchWeb('tvly-secret', SEARCH_INPUT)).rejects.toThrow(message)
  })

  it('surfaces the reason Tavily gives for a refused request', async () => {
    mockFetch.mockResolvedValue(
      errorResponse(400, JSON.stringify({ detail: { error: 'All URLs failed validation.' } }))
    )

    await expect(extractPages('tvly-secret', { urls: ['x'], query: null, depth: 'basic' })).rejects.toThrow(
      'Tavily request failed (400): All URLs failed validation.'
    )
  })

  it('lists the validation messages of a 422', async () => {
    mockFetch.mockResolvedValue(
      errorResponse(422, JSON.stringify({ detail: [{ msg: 'Field required' }, { msg: 'Input too long' }] }))
    )

    await expect(searchWeb('tvly-secret', SEARCH_INPUT)).rejects.toThrow(
      'Tavily request failed (422): Field required; Input too long'
    )
  })
})
