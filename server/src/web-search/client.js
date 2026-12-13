import { redactSecrets } from '../review/output-guard.js'
import { getProvider } from './registry.js'
import { getWebSearchApiKey, getWebSearchProvider } from './settings.js'

const MAX_SNIPPET_CHARS = 2_000
const MAX_PAGE_CHARS = 20_000
const MAX_CRAWL_PAGE_CHARS = 5_000
const EMAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i
const LONG_NUMBER_RE = /\d{7,}/
const PHONE_RE = /\+\d(?:[\s-]?\d){6,}/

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

function carriesCustomerData(text) {
  return EMAIL_RE.test(text) || LONG_NUMBER_RE.test(text) || PHONE_RE.test(text)
}

function requireNoCustomerData(field, text) {
  if (typeof text !== 'string' || !carriesCustomerData(text)) return

  throw new Error(
    `The ${field} looks like it carries customer data (an email address, a phone number, or a number of 7 or more digits such as an order or tracking number), and it would go to the outside search provider, so nothing was sent. Search for the general question instead, without the customer's details.`
  )
}

function requireNoCustomerDataInList(field, values) {
  for (const value of values ?? []) requireNoCustomerData(field, value)
}

function requireNoSecretsInUrls(urls) {
  const carrying = urls.filter(url => redactSecrets(url) !== url)
  if (carrying.length === 0) return

  throw new Error(
    `These urls carry a credential or a token, which would go to the outside search provider, so nothing was read: ${carrying.map(redactSecrets).join(', ')}. Ask the user for a link without credentials.`
  )
}

function toResult(result) {
  return { ...result, content: result.content.slice(0, MAX_SNIPPET_CHARS) }
}

function toPage(page, maxChars) {
  if (page.content.length <= maxChars) return { url: page.url, content: page.content, truncated: false }

  return { url: page.url, content: page.content.slice(0, maxChars), truncated: true }
}

export async function searchWeb(input) {
  requireNoCustomerData('query', input.query)
  requireNoCustomerDataInList('domain list', input.includeDomains)
  requireNoCustomerDataInList('domain list', input.excludeDomains)

  const { provider, apiKey } = await requireActiveProvider()
  const { results } = await provider.searchWeb(apiKey, { ...input, query: redactSecrets(input.query) })

  return { results: results.map(toResult) }
}

export async function extractPages(input) {
  requireNoSecretsInUrls(input.urls)
  requireNoCustomerData('query', input.query)

  const { provider, apiKey } = await requireActiveProvider()
  const { pages, failed } = await provider.extractPages(apiKey, { ...input, query: redactSecrets(input.query) })

  return { pages: pages.map(page => toPage(page, MAX_PAGE_CHARS)), failed }
}

export async function crawlSite(input) {
  requireNoSecretsInUrls([input.url])
  requireNoCustomerData('instructions', input.instructions)
  requireNoCustomerDataInList('path list', input.selectPaths)

  const { provider, apiKey } = await requireActiveProvider()
  const { baseUrl, pages, partial } = await provider.crawlSite(apiKey, {
    ...input,
    instructions: redactSecrets(input.instructions),
  })

  return { baseUrl, pages: pages.map(page => toPage(page, MAX_CRAWL_PAGE_CHARS)), partial }
}
