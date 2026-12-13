import { redactSecrets } from '../review/output-guard.js'
import { getProvider } from './registry.js'
import { getWebSearchApiKey, getWebSearchProvider } from './settings.js'

const MAX_SNIPPET_CHARS = 2_000
const MAX_PAGE_CHARS = 20_000
const MAX_CRAWL_PAGE_CHARS = 5_000

const NOT_CONFIGURED_ERROR =
  'Web search is not configured. Pick a provider and set its API key in the admin panel (Web search section).'

async function resolveActiveProvider() {
  const provider = getProvider(await getWebSearchProvider())

  return { provider, apiKey: await getWebSearchApiKey(provider.id) }
}

async function requireActiveProvider() {
  const active = await resolveActiveProvider()
  if (!active.apiKey) throw new Error(NOT_CONFIGURED_ERROR)

  return active
}

export async function isConfigured() {
  const { apiKey } = await resolveActiveProvider()

  return Boolean(apiKey)
}

function toResult(result) {
  return { ...result, content: result.content.slice(0, MAX_SNIPPET_CHARS) }
}

function toPage(page, maxChars) {
  if (page.content.length <= maxChars) return { url: page.url, content: page.content, truncated: false }

  return { url: page.url, content: page.content.slice(0, maxChars), truncated: true }
}

export async function searchWeb(input) {
  const { provider, apiKey } = await requireActiveProvider()
  const { results } = await provider.searchWeb(apiKey, { ...input, query: redactSecrets(input.query) })

  return { results: results.map(toResult) }
}

export async function extractPages(input) {
  const { provider, apiKey } = await requireActiveProvider()
  const { pages, failed } = await provider.extractPages(apiKey, {
    ...input,
    urls: input.urls.map(redactSecrets),
    query: redactSecrets(input.query),
  })

  return { pages: pages.map(page => toPage(page, MAX_PAGE_CHARS)), failed }
}

export async function crawlSite(input) {
  const { provider, apiKey } = await requireActiveProvider()
  const { baseUrl, pages, partial } = await provider.crawlSite(apiKey, {
    ...input,
    url: redactSecrets(input.url),
    instructions: redactSecrets(input.instructions),
  })

  return { baseUrl, pages: pages.map(page => toPage(page, MAX_CRAWL_PAGE_CHARS)), partial }
}
