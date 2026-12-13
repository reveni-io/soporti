import { requestJson } from './http.js'

export const id = 'tavily'
export const label = 'Tavily'

const API_URL = 'https://api.tavily.com'
const SEARCH_TIMEOUT_MS = 30_000
const EXTRACT_TIMEOUT_MS = 45_000
const CRAWL_TIMEOUT_SECONDS = 60
const CRAWL_REQUEST_TIMEOUT_MS = 70_000
const PAGE_FORMAT = 'markdown'

const STATUS_ERRORS = {
  401: 'Tavily rejected the API key. Set a valid one in the admin panel (Web search section).',
  429: 'Tavily is rate limiting the requests. Wait a moment and try again.',
  432: 'The Tavily plan has used up its credits for this period. An admin has to upgrade the plan or wait for the next period.',
  433: 'The Tavily pay-as-you-go spending limit has been reached. An admin has to raise it in the Tavily dashboard.',
}

function readErrorDetail(body) {
  const detail = body?.detail
  if (typeof detail?.error === 'string') return detail.error
  if (Array.isArray(detail)) return detail.map(item => item?.msg).join('; ')

  return ''
}

function post(path, { apiKey, body, timeoutMs }) {
  return requestJson(`${API_URL}${path}`, {
    vendor: label,
    apiKey,
    body,
    timeoutMs,
    statusErrors: STATUS_ERRORS,
    readErrorDetail,
  })
}

function toSearchResult(result) {
  return {
    title: result.title,
    url: result.url,
    content: result.content ?? '',
    publishedDate: result.published_date ?? null,
  }
}

function toPage(result) {
  return { url: result.url, content: result.raw_content ?? '' }
}

function toFailure(failure) {
  return { url: failure.url, error: failure.error }
}

export async function searchWeb(apiKey, input) {
  const data = await post('/search', {
    apiKey,
    timeoutMs: SEARCH_TIMEOUT_MS,
    body: {
      query: input.query,
      search_depth: input.depth,
      topic: input.topic,
      max_results: input.maxResults,
      start_date: input.startDate,
      end_date: input.endDate,
      include_domains: input.includeDomains,
      exclude_domains: input.excludeDomains,
    },
  })

  return { results: (data.results ?? []).map(toSearchResult) }
}

export async function extractPages(apiKey, input) {
  const data = await post('/extract', {
    apiKey,
    timeoutMs: EXTRACT_TIMEOUT_MS,
    body: { urls: input.urls, query: input.query, extract_depth: input.depth, format: PAGE_FORMAT },
  })

  return {
    pages: (data.results ?? []).map(toPage),
    failed: (data.failed_results ?? []).map(toFailure),
  }
}

export async function crawlSite(apiKey, input) {
  const data = await post('/crawl', {
    apiKey,
    timeoutMs: CRAWL_REQUEST_TIMEOUT_MS,
    body: {
      url: input.url,
      instructions: input.instructions,
      select_paths: input.selectPaths,
      max_depth: input.maxDepth,
      limit: input.limit,
      allow_external: false,
      extract_depth: input.depth,
      format: PAGE_FORMAT,
      timeout: CRAWL_TIMEOUT_SECONDS,
    },
  })

  return { baseUrl: data.base_url, pages: (data.results ?? []).map(toPage), partial: false }
}
