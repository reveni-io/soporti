import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { searchWeb, extractPages, crawlSite, id, label } = await import('./firecrawl.js')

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

const CRAWL_INPUT = {
  url: 'https://docs.example.com',
  instructions: 'pages about webhooks',
  selectPaths: ['/docs/.*'],
  maxDepth: 2,
  limit: 10,
  depth: 'basic',
}

function okResponse(data) {
  return { ok: true, status: 200, json: async () => data }
}

function errorResponse(status, body) {
  return { ok: false, status, text: async () => body }
}

function bodyOf(callIndex) {
  return JSON.parse(mockFetch.mock.calls[callIndex][1].body)
}

function crawlStatus(status, data = []) {
  return okResponse({ status, total: data.length, completed: data.length, data })
}

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('firecrawl provider', () => {
  it('is registered as Firecrawl', () => {
    expect({ id, label }).toEqual({ id: 'firecrawl', label: 'Firecrawl' })
  })
})

describe('searchWeb', () => {
  it('searches the web with the key and returns the description as the excerpt', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        success: true,
        data: {
          web: [
            { url: 'https://docs.sendcloud.com/webhooks', title: 'Webhooks', description: 'Retries five times.' },
            { url: 'https://docs.sendcloud.com/changelog', title: 'Changelog' },
          ],
        },
      })
    )

    const result = await searchWeb('fc-secret', SEARCH_INPUT)

    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toBe('https://api.firecrawl.dev/v2/search')
    expect(mockFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer fc-secret')
    expect(bodyOf(0)).toEqual({ query: 'sendcloud webhook retries', limit: 5, sources: ['web'] })
    expect(result).toEqual({
      results: [
        {
          title: 'Webhooks',
          url: 'https://docs.sendcloud.com/webhooks',
          content: 'Retries five times.',
          publishedDate: null,
        },
        { title: 'Changelog', url: 'https://docs.sendcloud.com/changelog', content: '', publishedDate: null },
      ],
    })
  })

  it('searches the news with their snippet and date', async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        data: {
          news: [
            { title: 'Carrier outage', url: 'https://news.example.com/1', snippet: 'Delays.', date: '2 days ago' },
          ],
        },
      })
    )

    const result = await searchWeb('fc-secret', { ...SEARCH_INPUT, topic: 'news' })

    expect(bodyOf(0).sources).toEqual(['news'])
    expect(result.results).toEqual([
      { title: 'Carrier outage', url: 'https://news.example.com/1', content: 'Delays.', publishedDate: '2 days ago' },
    ])
  })

  it('turns the date range into a custom time filter', async () => {
    mockFetch.mockResolvedValue(okResponse({ data: { web: [] } }))

    await searchWeb('fc-secret', { ...SEARCH_INPUT, startDate: '2026-12-01', endDate: '2026-12-13' })
    await searchWeb('fc-secret', { ...SEARCH_INPUT, startDate: '2026-02-09' })

    expect(bodyOf(0).tbs).toBe('cdr:1,cd_min:12/1/2026,cd_max:12/13/2026')
    expect(bodyOf(1).tbs).toBe('cdr:1,cd_min:2/9/2026')
  })

  it('restricts to the included domains, which already leaves the excluded ones out', async () => {
    mockFetch.mockResolvedValue(okResponse({ data: { web: [] } }))

    await searchWeb('fc-secret', { ...SEARCH_INPUT, includeDomains: ['shopify.dev'], excludeDomains: ['reddit.com'] })
    await searchWeb('fc-secret', { ...SEARCH_INPUT, excludeDomains: ['reddit.com'] })

    expect(bodyOf(0)).toMatchObject({ includeDomains: ['shopify.dev'] })
    expect(bodyOf(0)).not.toHaveProperty('excludeDomains')
    expect(bodyOf(1)).toMatchObject({ excludeDomains: ['reddit.com'] })
    expect(bodyOf(1)).not.toHaveProperty('includeDomains')
  })

  it('reads the results in advanced depth and returns their markdown as the excerpt', async () => {
    mockFetch.mockResolvedValue(
      okResponse({ data: { web: [{ url: 'https://a.example.com', title: 'A', description: 'd', markdown: '# A' }] } })
    )

    const result = await searchWeb('fc-secret', { ...SEARCH_INPUT, depth: 'advanced' })

    expect(bodyOf(0).scrapeOptions).toEqual({ formats: ['markdown'], onlyMainContent: true })
    expect(result.results[0].content).toBe('# A')
  })

  it('returns no results when Firecrawl sends none', async () => {
    mockFetch.mockResolvedValue(okResponse({ success: true }))

    expect(await searchWeb('fc-secret', SEARCH_INPUT)).toEqual({ results: [] })
  })
})

describe('extractPages', () => {
  it('scrapes every url as markdown and reports the ones that failed', async () => {
    mockFetch.mockImplementation(async (_url, init) => {
      const { url } = JSON.parse(init.body)
      if (url.endsWith('/a')) return okResponse({ data: { markdown: '# A', metadata: { statusCode: 200 } } })
      if (url.endsWith('/b')) return okResponse({ data: { markdown: 'Not found', metadata: { statusCode: 404 } } })
      return errorResponse(408, JSON.stringify({ success: false, error: 'Request timed out' }))
    })

    const result = await extractPages('fc-secret', {
      urls: ['https://example.com/a', 'https://example.com/b', 'https://example.com/c'],
      query: 'refund window',
      depth: 'basic',
    })

    expect(mockFetch).toHaveBeenCalledTimes(3)
    expect(mockFetch.mock.calls[0][0]).toBe('https://api.firecrawl.dev/v2/scrape')
    expect(bodyOf(0)).toEqual({
      url: 'https://example.com/a',
      formats: ['markdown'],
      onlyMainContent: true,
      proxy: 'basic',
    })
    expect(result).toEqual({
      pages: [{ url: 'https://example.com/a', content: '# A' }],
      failed: [
        { url: 'https://example.com/b', error: 'The page answered with status 404.' },
        { url: 'https://example.com/c', error: 'Firecrawl request failed (408): Request timed out' },
      ],
    })
  })

  it('lets the proxy escalate in advanced depth', async () => {
    mockFetch.mockResolvedValue(okResponse({ data: {} }))

    const result = await extractPages('fc-secret', { urls: ['https://example.com'], query: null, depth: 'advanced' })

    expect(bodyOf(0).proxy).toBe('auto')
    expect(result.pages).toEqual([{ url: 'https://example.com', content: '' }])
  })
})

describe('crawlSite', () => {
  it('starts the crawl, waits until it completes and returns its pages', async () => {
    vi.useFakeTimers()
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-1' }))
      .mockResolvedValueOnce(crawlStatus('scraping'))
      .mockResolvedValueOnce(
        crawlStatus('completed', [
          {
            markdown: 'page a',
            metadata: { url: 'https://docs.example.com/a', sourceURL: 'https://docs.example.com/a?x' },
          },
          { metadata: { sourceURL: 'https://docs.example.com/b' } },
        ])
      )

    const pending = crawlSite('fc-secret', CRAWL_INPUT)
    await vi.advanceTimersByTimeAsync(2_000)
    const result = await pending

    expect(mockFetch).toHaveBeenCalledTimes(3)
    expect(mockFetch.mock.calls[0][0]).toBe('https://api.firecrawl.dev/v2/crawl')
    expect(bodyOf(0)).toEqual({
      url: 'https://docs.example.com',
      prompt: 'pages about webhooks',
      includePaths: ['/docs/.*'],
      maxDiscoveryDepth: 2,
      limit: 10,
      allowExternalLinks: false,
      scrapeOptions: { formats: ['markdown'], onlyMainContent: true, proxy: 'basic' },
    })
    expect(mockFetch.mock.calls[1][0]).toBe('https://api.firecrawl.dev/v2/crawl/crawl-1')
    expect(mockFetch.mock.calls[1][1].method).toBe('GET')
    expect(result).toEqual({
      baseUrl: 'https://docs.example.com',
      pages: [
        { url: 'https://docs.example.com/a', content: 'page a' },
        { url: 'https://docs.example.com/b', content: '' },
      ],
      partial: false,
    })
  })

  it('returns the pages read so far, flagged partial, when the crawl outlives the wait', async () => {
    vi.useFakeTimers()
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-2' }))
      .mockResolvedValue(
        crawlStatus('scraping', [{ markdown: 'page a', metadata: { url: 'https://docs.example.com/a' } }])
      )

    const pending = crawlSite('fc-secret', CRAWL_INPUT)
    await vi.advanceTimersByTimeAsync(62_000)
    const result = await pending

    expect(result.partial).toBe(true)
    expect(result.pages).toEqual([{ url: 'https://docs.example.com/a', content: 'page a' }])
    const [cancelUrl, cancelInit] = mockFetch.mock.calls.at(-1)
    expect(cancelUrl).toBe('https://api.firecrawl.dev/v2/crawl/crawl-2')
    expect(cancelInit.method).toBe('DELETE')
  })

  it('keeps the pages read so far, flagged partial, when a later status read fails', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-4' }))
      .mockResolvedValueOnce(
        crawlStatus('scraping', [{ markdown: 'page a', metadata: { url: 'https://docs.example.com/a' } }])
      )
      .mockResolvedValueOnce(errorResponse(429, '{"success":false,"error":"Rate limit exceeded"}'))
      .mockResolvedValueOnce(okResponse({ status: 'cancelled' }))

    const pending = crawlSite('fc-secret', CRAWL_INPUT)
    await vi.advanceTimersByTimeAsync(2_000)
    const result = await pending

    expect(result).toEqual({
      baseUrl: 'https://docs.example.com',
      pages: [{ url: 'https://docs.example.com/a', content: 'page a' }],
      partial: true,
    })
    expect(mockFetch).toHaveBeenCalledTimes(4)
    expect(mockFetch.mock.calls[3][0]).toBe('https://api.firecrawl.dev/v2/crawl/crawl-4')
    expect(mockFetch.mock.calls[3][1].method).toBe('DELETE')
  })

  it('still answers when the unfinished crawl cannot be cancelled', async () => {
    vi.useFakeTimers()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-5' }))
      .mockResolvedValueOnce(crawlStatus('scraping'))
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockRejectedValueOnce(new Error('socket hang up'))

    const pending = crawlSite('fc-secret', CRAWL_INPUT)
    await vi.advanceTimersByTimeAsync(2_000)
    const result = await pending
    await vi.advanceTimersByTimeAsync(0)

    expect(result).toEqual({ baseUrl: 'https://docs.example.com', pages: [], partial: true })
    expect(consoleError).toHaveBeenCalledWith('Failed to cancel the Firecrawl crawl crawl-5:', 'socket hang up')
  })

  it('cancels the crawl it started when the first status read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-6' }))
      .mockResolvedValueOnce(errorResponse(429, '{"success":false,"error":"Rate limit exceeded"}'))
      .mockResolvedValueOnce(okResponse({ status: 'cancelled' }))

    await expect(crawlSite('fc-secret', CRAWL_INPUT)).rejects.toThrow(/rate limiting/)

    expect(mockFetch).toHaveBeenCalledTimes(3)
    expect(mockFetch.mock.calls[2][0]).toBe('https://api.firecrawl.dev/v2/crawl/crawl-6')
    expect(mockFetch.mock.calls[2][1].method).toBe('DELETE')
  })

  it('fails when Firecrawl could not finish the crawl', async () => {
    mockFetch
      .mockResolvedValueOnce(okResponse({ success: true, id: 'crawl-3' }))
      .mockResolvedValueOnce(crawlStatus('failed'))

    await expect(crawlSite('fc-secret', CRAWL_INPUT)).rejects.toThrow(
      'Firecrawl could not finish the crawl (status: failed).'
    )
  })
})

describe('failures', () => {
  it.each([
    [401, /Firecrawl rejected the API key/],
    [402, /run out of credits/],
    [429, /rate limiting/],
  ])('explains a %i from Firecrawl', async (status, message) => {
    mockFetch.mockResolvedValue(errorResponse(status, '{"success":false,"error":"raw"}'))

    await expect(searchWeb('fc-secret', SEARCH_INPUT)).rejects.toThrow(message)
  })

  it('surfaces the error Firecrawl gives for a refused request', async () => {
    mockFetch.mockResolvedValue(errorResponse(400, '{"success":false,"error":"Invalid URL"}'))

    await expect(crawlSite('fc-secret', CRAWL_INPUT)).rejects.toThrow('Firecrawl request failed (400): Invalid URL')
  })
})
