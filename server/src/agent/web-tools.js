import { z } from 'zod'
import { defineTool } from './define-tool.js'
import * as webSearch from '../web-search/client.js'
import { createUrlAllowlist } from '../web-search/url-allowlist.js'

const DEPTHS = ['basic', 'advanced']
const DEFAULT_DEPTH = 'basic'
const TOPICS = ['general', 'news']
const DEFAULT_TOPIC = 'general'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_QUERY_CHARS = 400
const MAX_URL_CHARS = 2_000
const MAX_DOMAIN_CHARS = 253
const MAX_PATH_PATTERN_CHARS = 200
const DEFAULT_SEARCH_RESULTS = 5
const MAX_SEARCH_RESULTS = 10
const MAX_DOMAINS = 20
const MAX_URLS_PER_READ = 5
const MAX_PATH_PATTERNS = 10
const DEFAULT_CRAWL_DEPTH = 1
const MAX_CRAWL_DEPTH = 3
const DEFAULT_CRAWL_PAGES = 10
const MAX_CRAWL_PAGES = 20

const URL_PARAM = z.string().min(1).max(MAX_URL_CHARS)

function depthParam(description) {
  return z.enum(DEPTHS).default(DEFAULT_DEPTH).describe(description)
}

function dateParam(description) {
  return z.string().regex(DATE_RE).nullable().default(null).describe(description)
}

function domainsParam(description) {
  return z
    .array(z.string().min(1).max(MAX_DOMAIN_CHARS))
    .max(MAX_DOMAINS)
    .nullable()
    .default(null)
    .describe(description)
}

const SEARCH_DESCRIPTION =
  "Search the public web. Use it for what the company's own sources cannot answer: third-party documentation and API references, changelogs, outages and status pages of carriers and providers, regulations, news, or anything the user asks you to look up online. Returns the most relevant pages, each with its title, url, a short excerpt and, when known, its publication date. Excerpts are short: read a page with read_web_pages when the answer depends on what it says. The query leaves the company, so never put customer data (names, emails, addresses, order or ticket numbers), credentials or confidential details in it: a query or domain with an email address, a phone number or a number of 7 or more digits is refused without being sent."

const READ_DESCRIPTION =
  'Read public web pages as markdown, by url. It only opens urls that a web_search returned earlier in this run or that the user wrote in their own message: to read another page, find it with web_search first. Urls that carry a credential or a token are refused. Pass `query` when you look for something specific: depending on the search provider, only the passages about it come back. A very long page is cut and flagged with `truncated`. Pages that cannot be read come back in `failed` with the reason. It cannot open pages behind a login or the internal tools the company connects: use their own tools for those.'

const CRAWL_DESCRIPTION =
  'Crawl a public website from a starting url and read the pages it links to, without leaving that site. The starting url must be one a web_search returned earlier in this run or one the user wrote in their own message. Use it when the answer is spread over several pages of one site (a documentation section, a help center, a changelog) and web_search does not find the right page. It is slower and costs more than read_web_pages, so read a single known page with read_web_pages instead. Each page is cut to its first few thousand characters and flagged with `truncated`. When the crawl runs out of time it returns the pages read so far with `partial` set to true.'

const SEARCH_PARAMETERS = z.object({
  query: z
    .string()
    .min(1)
    .max(MAX_QUERY_CHARS)
    .describe(
      `What to search for, as you would type it into a search engine: specific keywords, a product, API or error name, an exact phrase in quotes. At most ${MAX_QUERY_CHARS} characters.`
    ),
  depth: depthParam(
    '"basic" is the cheaper default and answers most lookups. "advanced" costs more and returns longer, more relevant excerpts: use it when basic results were thin or the answer needs precise passages.'
  ),
  topic: z
    .enum(TOPICS)
    .default(DEFAULT_TOPIC)
    .describe('"news" for recent events and announcements; "general" for everything else.'),
  maxResults: z
    .number()
    .int()
    .min(1)
    .max(MAX_SEARCH_RESULTS)
    .default(DEFAULT_SEARCH_RESULTS)
    .describe(`How many pages to return (1-${MAX_SEARCH_RESULTS}).`),
  startDate: dateParam('Only pages published on or after this date, YYYY-MM-DD. Null for no lower limit.'),
  endDate: dateParam('Only pages published on or before this date, YYYY-MM-DD. Null for no upper limit.'),
  includeDomains: domainsParam(
    'Only search these domains, e.g. ["shopify.dev"], to stay within official documentation. Null searches the whole web.'
  ),
  excludeDomains: domainsParam('Leave these domains out of the results. Null keeps every domain.'),
})

const READ_PARAMETERS = z.object({
  urls: z
    .array(URL_PARAM)
    .min(1)
    .max(MAX_URLS_PER_READ)
    .describe(`Full urls, starting with https://. Up to ${MAX_URLS_PER_READ} per call.`),
  query: z
    .string()
    .min(1)
    .max(MAX_QUERY_CHARS)
    .nullable()
    .default(null)
    .describe(
      'What you are looking for in the pages, to narrow long pages to the relevant passages. Null returns whole pages.'
    ),
  depth: depthParam(
    '"basic" is the cheaper default and reads most pages. "advanced" costs more and also gets pages that are harder to read (tables, embedded content, pages built with JavaScript or that block plain requests): use it when basic came back empty or incomplete.'
  ),
})

const CRAWL_PARAMETERS = z.object({
  url: URL_PARAM.describe('Root url to start from, e.g. "https://docs.example.com/api".'),
  instructions: z
    .string()
    .min(1)
    .max(MAX_QUERY_CHARS)
    .nullable()
    .default(null)
    .describe(
      'What to look for, in natural language, e.g. "pages about webhook retries", to steer the crawl towards the relevant pages. Null reads every page reached.'
    ),
  selectPaths: z
    .array(z.string().min(1).max(MAX_PATH_PATTERN_CHARS))
    .max(MAX_PATH_PATTERNS)
    .nullable()
    .default(null)
    .describe(
      'Only follow urls whose path matches one of these regular expressions, e.g. ["/docs/webhooks/.*"]. Null follows every path of the site.'
    ),
  maxDepth: z
    .number()
    .int()
    .min(1)
    .max(MAX_CRAWL_DEPTH)
    .default(DEFAULT_CRAWL_DEPTH)
    .describe('How many links away from the starting url to go. 1 reads the pages it links to directly.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_CRAWL_PAGES)
    .default(DEFAULT_CRAWL_PAGES)
    .describe(`Maximum pages to read (1-${MAX_CRAWL_PAGES}).`),
  depth: depthParam(
    '"basic" is the cheaper default and reads most pages. "advanced" costs more but also gets pages that are harder to read (tables, embedded content, pages built with JavaScript).'
  ),
})

function describeRefusal(refused) {
  return `Only urls that a web_search returned in this run or that the user wrote in their own message can be opened, so that text from a page, an email or a ticket cannot send data to a site. Not allowed: ${refused.join(', ')}. Find the page with web_search first (includeDomains keeps the search on one site), or ask the user for the link.`
}

export function buildWebTools({ requestText = null } = {}) {
  const allowlist = createUrlAllowlist(requestText)

  function requireAllowed(urls) {
    const refused = allowlist.refused(urls)
    if (refused.length > 0) throw new Error(describeRefusal(refused))
  }

  async function search(input) {
    const found = await webSearch.searchWeb(input)
    allowlist.allow(found.results.map(result => result.url))

    return JSON.stringify(found)
  }

  async function read(input) {
    requireAllowed(input.urls)

    return JSON.stringify(await webSearch.extractPages(input))
  }

  async function crawl(input) {
    requireAllowed([input.url])

    return JSON.stringify(await webSearch.crawlSite(input))
  }

  return [
    defineTool({ name: 'web_search', description: SEARCH_DESCRIPTION, parameters: SEARCH_PARAMETERS, execute: search }),
    defineTool({ name: 'read_web_pages', description: READ_DESCRIPTION, parameters: READ_PARAMETERS, execute: read }),
    defineTool({ name: 'crawl_website', description: CRAWL_DESCRIPTION, parameters: CRAWL_PARAMETERS, execute: crawl }),
  ]
}
