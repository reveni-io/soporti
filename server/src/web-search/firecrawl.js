import { requestJson } from './http.js'

export const id = 'firecrawl'
export const label = 'Firecrawl'

const API_URL = 'https://api.firecrawl.dev/v2'
const SEARCH_TIMEOUT_MS = 45_000
const SCRAPE_TIMEOUT_MS = 45_000
const CRAWL_REQUEST_TIMEOUT_MS = 15_000
const CRAWL_DEADLINE_MS = 60_000
const CRAWL_POLL_INTERVAL_MS = 2_000
const CRAWL_IN_PROGRESS = 'scraping'
const CRAWL_COMPLETED = 'completed'
const ADVANCED_DEPTH = 'advanced'
const FIRST_ERROR_STATUS = 400
const SOURCE_BY_TOPIC = { general: 'web', news: 'news' }
const PROXY_BY_DEPTH = { basic: 'basic', advanced: 'auto' }
const MARKDOWN_SCRAPE = { formats: ['markdown'], onlyMainContent: true }

const STATUS_ERRORS = {
  401: 'Firecrawl rejected the API key. Set a valid one in the admin panel (Web search section).',
  402: 'The Firecrawl account has run out of credits. An admin has to add credits or upgrade the plan.',
  429: 'Firecrawl is rate limiting the requests. Wait a moment and try again.',
}

function readErrorDetail(body) {
  return typeof body?.error === 'string' ? body.error : ''
}

function request(path, { apiKey, method, body, timeoutMs }) {
  return requestJson(`${API_URL}${path}`, {
    vendor: label,
    apiKey,
    method,
    body,
    timeoutMs,
    statusErrors: STATUS_ERRORS,
    readErrorDetail,
  })
}

function wait(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

function toFirecrawlDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number)

  return `${month}/${day}/${year}`
}

function buildTimeFilter({ startDate, endDate }) {
  if (!startDate && !endDate) return null

  const parts = ['cdr:1']
  if (startDate) parts.push(`cd_min:${toFirecrawlDate(startDate)}`)
  if (endDate) parts.push(`cd_max:${toFirecrawlDate(endDate)}`)

  return parts.join(',')
}

function buildDomainFilter({ includeDomains, excludeDomains }) {
  if (includeDomains?.length > 0) return { includeDomains }

  return { excludeDomains }
}

function toSearchResult(result) {
  return {
    title: result.title,
    url: result.url,
    content: result.markdown ?? result.description ?? result.snippet ?? '',
    publishedDate: result.date ?? null,
  }
}

export async function searchWeb(apiKey, input) {
  const source = SOURCE_BY_TOPIC[input.topic]
  const data = await request('/search', {
    apiKey,
    timeoutMs: SEARCH_TIMEOUT_MS,
    body: {
      query: input.query,
      limit: input.maxResults,
      sources: [source],
      tbs: buildTimeFilter(input),
      ...buildDomainFilter(input),
      scrapeOptions: input.depth === ADVANCED_DEPTH ? MARKDOWN_SCRAPE : null,
    },
  })

  return { results: (data.data?.[source] ?? []).map(toSearchResult) }
}

async function scrapePage(apiKey, { url, depth }) {
  const data = await request('/scrape', {
    apiKey,
    timeoutMs: SCRAPE_TIMEOUT_MS,
    body: { url, ...MARKDOWN_SCRAPE, proxy: PROXY_BY_DEPTH[depth] },
  })

  const statusCode = data.data?.metadata?.statusCode
  if (statusCode >= FIRST_ERROR_STATUS) throw new Error(`The page answered with status ${statusCode}.`)

  return { url, content: data.data?.markdown ?? '' }
}

export async function extractPages(apiKey, { urls, depth }) {
  const outcomes = await Promise.allSettled(urls.map(url => scrapePage(apiKey, { url, depth })))

  return {
    pages: outcomes.filter(outcome => outcome.status === 'fulfilled').map(outcome => outcome.value),
    failed: outcomes.flatMap((outcome, index) => {
      if (outcome.status === 'fulfilled') return []
      return [{ url: urls[index], error: outcome.reason.message }]
    }),
  }
}

function crawlPath(crawlId) {
  return `/crawl/${encodeURIComponent(crawlId)}`
}

function readCrawl(apiKey, crawlId) {
  return request(crawlPath(crawlId), { apiKey, timeoutMs: CRAWL_REQUEST_TIMEOUT_MS })
}

async function readCrawlOrNull(apiKey, crawlId) {
  try {
    return await readCrawl(apiKey, crawlId)
  } catch (err) {
    console.error(`Failed to read the status of the Firecrawl crawl ${crawlId}:`, err.message)
    return null
  }
}

async function cancelCrawl(apiKey, crawlId) {
  try {
    await request(crawlPath(crawlId), { apiKey, method: 'DELETE', timeoutMs: CRAWL_REQUEST_TIMEOUT_MS })
  } catch (err) {
    console.error(`Failed to cancel the Firecrawl crawl ${crawlId}:`, err.message)
  }
}

async function waitForCrawlOrCancel(apiKey, crawlId) {
  try {
    return await waitForCrawl(apiKey, crawlId)
  } catch (err) {
    cancelCrawl(apiKey, crawlId)
    throw err
  }
}

async function waitForCrawl(apiKey, crawlId) {
  const deadline = Date.now() + CRAWL_DEADLINE_MS
  let crawl = await readCrawl(apiKey, crawlId)

  while (crawl.status === CRAWL_IN_PROGRESS && Date.now() < deadline) {
    await wait(CRAWL_POLL_INTERVAL_MS)
    const next = await readCrawlOrNull(apiKey, crawlId)
    if (!next) return crawl

    crawl = next
  }

  return crawl
}

function toCrawledPage(page) {
  return { url: page.metadata?.url ?? page.metadata?.sourceURL, content: page.markdown ?? '' }
}

export async function crawlSite(apiKey, input) {
  const started = await request('/crawl', {
    apiKey,
    timeoutMs: CRAWL_REQUEST_TIMEOUT_MS,
    body: {
      url: input.url,
      prompt: input.instructions,
      includePaths: input.selectPaths,
      maxDiscoveryDepth: input.maxDepth,
      limit: input.limit,
      allowExternalLinks: false,
      scrapeOptions: { ...MARKDOWN_SCRAPE, proxy: PROXY_BY_DEPTH[input.depth] },
    },
  })

  const crawl = await waitForCrawlOrCancel(apiKey, started.id)
  if (crawl.status === CRAWL_IN_PROGRESS) cancelCrawl(apiKey, started.id)
  if (crawl.status !== CRAWL_IN_PROGRESS && crawl.status !== CRAWL_COMPLETED) {
    throw new Error(`Firecrawl could not finish the crawl (status: ${crawl.status}).`)
  }

  return {
    baseUrl: input.url,
    pages: (crawl.data ?? []).map(toCrawledPage),
    partial: crawl.status !== CRAWL_COMPLETED,
  }
}
