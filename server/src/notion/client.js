import { setTimeout as sleep } from 'node:timers/promises'
import { MS_PER_SECOND } from '../constants.js'
import { getNotionToken, isNotionConfigured } from './settings.js'

const BASE_URL = 'https://api.notion.com/v1'
const NOTION_VERSION = '2026-03-11'
const MARKDOWN_VERSION = 'v2'
const REQUEST_TIMEOUT_MS = 15_000
const SEARCH_PAGE_SIZE = 20
const LIST_PAGE_SIZE = 100
const ROWS_PAGE_SIZE = 50
const MAX_PAGE_CHARS = 50_000
const WRONG_KIND_STATUSES = new Set([400, 404])
const NOTION_ID_RE = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/gi
const URL_QUERY_RE = /[?#].*$/
const READERS = [readPage, readDataSource, readDatabase]
const RATE_LIMITED_STATUS = 429
const NOT_FOUND_STATUS = 404
const MAX_RATE_LIMIT_RETRIES = 3
const RETRY_AFTER_SECONDS_RE = /^\d+$/
const DEFAULT_RETRY_AFTER_MS = 1_000
const MAX_RETRY_AFTER_MS = 30_000
const PAGES_ONLY_FILTER = { property: 'object', value: 'page' }
const LAST_EDITED_FIRST = { direction: 'descending', timestamp: 'last_edited_time' }
const UNINDEXED_PROPERTY_TYPES = new Set(['title', 'relation'])

function retryAfterMs(header) {
  if (!RETRY_AFTER_SECONDS_RE.test(header ?? '')) return DEFAULT_RETRY_AFTER_MS

  return Math.min(Number(header) * MS_PER_SECOND, MAX_RETRY_AFTER_MS)
}

async function toRequestError(res, method, path) {
  const text = await res.text()
  const error = new Error(`Notion API ${method} ${path} failed (${res.status}): ${text}`)
  error.status = res.status
  if (res.status === RATE_LIMITED_STATUS) error.retryAfterMs = retryAfterMs(res.headers.get('retry-after'))

  return error
}

async function send(method, path, { token, body }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Notion-Version': NOTION_VERSION,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

    if (!res.ok) throw await toRequestError(res, method, path)

    return res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function request(method, path, body, retries = MAX_RATE_LIMIT_RETRIES) {
  const token = await getNotionToken()

  if (!token) {
    throw new Error('Notion token not configured. Set it in the admin panel (Notion section).')
  }

  try {
    return await send(method, path, { token, body })
  } catch (err) {
    if (err.status !== RATE_LIMITED_STATUS || retries === 0) throw err

    await sleep(err.retryAfterMs)

    return request(method, path, body, retries - 1)
  }
}

function withCursor(body, cursor) {
  return cursor ? { ...body, start_cursor: cursor } : body
}

function paging(data) {
  const hasMore = Boolean(data.has_more)

  return {
    truncated: hasMore || data.request_status?.type === 'incomplete',
    nextCursor: hasMore ? data.next_cursor : null,
  }
}

function parseNotionId(value) {
  const ids = String(value).replace(URL_QUERY_RE, '').match(NOTION_ID_RE)
  return ids ? ids.at(-1) : null
}

function extractTextFromRichText(richTextArray) {
  if (!richTextArray || !Array.isArray(richTextArray)) return ''
  return richTextArray.map(rt => rt.plain_text || '').join('')
}

function extractPageTitle(page) {
  const props = page.properties || {}
  for (const prop of Object.values(props)) {
    if (prop.type === 'title') {
      return extractTextFromRichText(prop.title)
    }
  }
  return 'Untitled'
}

function rowDataSourceId(page) {
  return page.parent?.type === 'data_source_id' ? page.parent.data_source_id : null
}

function pageType(page) {
  return rowDataSourceId(page) ? 'row' : 'page'
}

function toSearchResult(item) {
  const isDataSource = item.object === 'data_source'

  return {
    id: item.id,
    title: isDataSource ? extractTextFromRichText(item.title) : extractPageTitle(item),
    url: item.url,
    type: isDataSource ? 'database' : pageType(item),
    lastEditedTime: item.last_edited_time,
  }
}

export async function searchPages(query, cursor = null) {
  const data = await request('POST', '/search', withCursor({ query, page_size: SEARCH_PAGE_SIZE }, cursor))

  return { results: (data.results || []).map(toSearchResult), ...paging(data) }
}

function toListedPage(page) {
  return {
    id: page.id,
    title: extractPageTitle(page),
    url: page.url,
    lastEditedTime: page.last_edited_time,
    dataSourceId: rowDataSourceId(page),
    propertiesText: extractPropertiesText(page),
  }
}

export async function listPagesByLastEdit(cursor = null) {
  const body = withCursor({ filter: PAGES_ONLY_FILTER, sort: LAST_EDITED_FIRST, page_size: LIST_PAGE_SIZE }, cursor)
  const data = await request('POST', '/search', body)

  return { pages: data.results.map(toListedPage), nextCursor: data.has_more ? data.next_cursor : null }
}

export async function getDataSourceTitle(id) {
  const dataSource = await request('GET', `/data_sources/${id}`)

  return extractTextFromRichText(dataSource.title)
}

export async function getPageMarkdown(id) {
  const rendered = await request('GET', `/pages/${id}/markdown?markdown_version=${MARKDOWN_VERSION}`)

  return {
    markdown: rendered.markdown,
    truncated: Boolean(rendered.truncated),
    unknownBlockIds: rendered.unknown_block_ids || [],
  }
}

export async function isBlockReadable(id) {
  try {
    await request('GET', `/blocks/${id}`)
    return true
  } catch (err) {
    if (err.status === NOT_FOUND_STATUS) return false
    throw err
  }
}

function stringifyDefined(value) {
  return value != null ? String(value) : ''
}

function extractDateRange(date) {
  if (!date) return ''
  return date.end ? `${date.start} → ${date.end}` : date.start
}

function extractUniqueId(uniqueId) {
  if (uniqueId?.number == null) return ''
  return uniqueId.prefix ? `${uniqueId.prefix}-${uniqueId.number}` : String(uniqueId.number)
}

function joinValues(values) {
  return values.filter(Boolean).join(', ')
}

const PROPERTY_EXTRACTORS = {
  title: prop => extractTextFromRichText(prop.title),
  rich_text: prop => extractTextFromRichText(prop.rich_text),
  number: prop => stringifyDefined(prop.number),
  select: prop => prop.select?.name || '',
  multi_select: prop => (prop.multi_select || []).map(s => s.name).join(', '),
  status: prop => prop.status?.name || '',
  date: prop => extractDateRange(prop.date),
  checkbox: prop => (prop.checkbox ? 'Yes' : 'No'),
  url: prop => prop.url || '',
  email: prop => prop.email || '',
  phone_number: prop => prop.phone_number || '',
  people: prop => joinValues((prop.people || []).map(p => p.name)),
  relation: prop => `(${(prop.relation || []).length} relations)`,
  formula: prop => extractPropertyValue(prop.formula),
  rollup: prop => extractPropertyValue(prop.rollup),
  string: value => value.string || '',
  boolean: value => (value.boolean ? 'Yes' : 'No'),
  array: value => joinValues((value.array || []).map(extractPropertyValue)),
  files: prop => joinValues((prop.files || []).map(file => file.name)),
  unique_id: prop => extractUniqueId(prop.unique_id),
  created_by: prop => prop.created_by?.name || '',
  last_edited_by: prop => prop.last_edited_by?.name || '',
  place: prop => joinValues([prop.place?.name, prop.place?.address]),
  verification: prop => prop.verification?.state || '',
}

function extractPropertyValue(prop) {
  if (!prop || !Object.hasOwn(PROPERTY_EXTRACTORS, prop.type)) return ''
  return PROPERTY_EXTRACTORS[prop.type](prop)
}

function extractRowEntry(row) {
  const entry = {}
  for (const [key, prop] of Object.entries(row.properties || {})) {
    const value = extractPropertyValue(prop)
    if (value) entry[key] = value
  }
  return entry
}

function extractPropertiesText(page) {
  const indexed = Object.entries(page.properties || {}).filter(([, prop]) => !UNINDEXED_PROPERTY_TYPES.has(prop?.type))

  return Object.entries(extractRowEntry({ properties: Object.fromEntries(indexed) }))
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n')
}

function toRow(row) {
  return { id: row.id, properties: extractRowEntry(row) }
}

async function queryRows(dataSourceId, cursor) {
  const body = withCursor({ page_size: ROWS_PAGE_SIZE }, cursor)
  const data = await request('POST', `/data_sources/${dataSourceId}/query`, body)

  return { rows: (data.results || []).map(toRow), ...paging(data) }
}

async function readPage(id) {
  const [page, rendered] = await Promise.all([request('GET', `/pages/${id}`), getPageMarkdown(id)])
  const { markdown } = rendered
  const isTooLong = markdown.length > MAX_PAGE_CHARS
  const rowProperties = rowDataSourceId(page) ? { properties: extractRowEntry(page) } : {}

  return {
    id: page.id,
    title: extractPageTitle(page),
    url: page.url,
    lastEditedTime: page.last_edited_time,
    type: pageType(page),
    content: isTooLong ? markdown.slice(0, MAX_PAGE_CHARS) : markdown,
    truncated: isTooLong || rendered.truncated,
    unreadBlocks: rendered.unknownBlockIds.length,
    ...rowProperties,
  }
}

async function readDataSource(id, cursor) {
  const dataSource = await request('GET', `/data_sources/${id}`)
  const rows = await queryRows(dataSource.id, cursor)

  return {
    id: dataSource.id,
    title: extractTextFromRichText(dataSource.title),
    url: dataSource.url,
    lastEditedTime: dataSource.last_edited_time,
    type: 'database',
    ...rows,
  }
}

async function readDatabase(id, cursor) {
  const database = await request('GET', `/databases/${id}`)
  const [dataSource, ...otherDataSources] = database.data_sources
  if (!dataSource) throw new Error(`The Notion database ${id} has no data source the integration can read.`)

  const rows = await queryRows(dataSource.id, cursor)

  return {
    id: database.id,
    title: extractTextFromRichText(database.title),
    url: database.url,
    lastEditedTime: database.last_edited_time,
    type: 'database',
    ...rows,
    otherDataSources: otherDataSources.map(source => ({ id: source.id, name: source.name })),
  }
}

export async function getPage(pageIdOrUrl, cursor = null) {
  const id = parseNotionId(pageIdOrUrl)
  if (!id) throw new Error(`"${pageIdOrUrl}" is not a Notion page ID or URL.`)

  let firstError = null
  for (const read of READERS) {
    try {
      return await read(id, cursor)
    } catch (err) {
      if (!WRONG_KIND_STATUSES.has(err.status)) throw err
      firstError ??= err
    }
  }

  throw firstError
}

export async function isConfigured() {
  return isNotionConfigured()
}
