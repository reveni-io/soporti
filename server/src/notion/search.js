import { searchIndexedNotionPages } from '../db/notion-pages.js'
import { searchPages } from './client.js'

const COMBINING_MARKS_RE = /\p{M}/gu
const TERM_RE = /[\p{L}\p{N}]+/gu
const NON_TERM_RE = /[^\p{L}\p{N}]+/gu
const WHITESPACE_RE = /\s+/g
const OFFSET_CURSOR_RE = /^\d+$/
const MIN_TERM_LENGTH = 2
const MAX_TERMS = 8
const RESULTS_PAGE_SIZE = 20
const SNIPPET_LEAD_CHARS = 80
const SNIPPET_LENGTH = 300

function foldText(text) {
  return text.normalize('NFD').replace(COMBINING_MARKS_RE, '').toLowerCase()
}

export function foldIndexText(text) {
  return foldText(text).replace(NON_TERM_RE, ' ')
}

function searchTerms(query) {
  const terms = foldText(query).match(TERM_RE) ?? []

  return [...new Set(terms)].filter(term => term.length >= MIN_TERM_LENGTH).slice(0, MAX_TERMS)
}

function parseOffset(cursor) {
  if (!OFFSET_CURSOR_RE.test(cursor ?? '')) return 0

  return Number(cursor)
}

function firstMatchIndex(foldedContent, terms) {
  const positions = terms.map(term => foldedContent.indexOf(term)).filter(position => position >= 0)

  return positions.length > 0 ? Math.min(...positions) : 0
}

function buildSnippet(content, terms) {
  const start = Math.max(0, firstMatchIndex(foldText(content), terms) - SNIPPET_LEAD_CHARS)

  return content
    .slice(start, start + SNIPPET_LENGTH)
    .replace(WHITESPACE_RE, ' ')
    .trim()
}

function describeKind(page) {
  if (!page.dataSourceId) return { type: 'page' }

  return { type: 'row', database: { id: page.dataSourceId, title: page.databaseTitle } }
}

function toIndexedResult(page, terms) {
  return {
    id: page.id,
    title: page.title,
    url: page.url,
    ...describeKind(page),
    lastEditedTime: page.lastEditedAt.toISOString(),
    snippet: buildSnippet(page.content, terms),
  }
}

async function searchIndex(terms, offset) {
  if (terms.length === 0) return []

  const prefixQuery = terms.map(term => `${term}:*`).join(' & ')

  return searchIndexedNotionPages(prefixQuery, { offset, limit: RESULTS_PAGE_SIZE + 1 })
}

async function searchTitles(query, offset) {
  if (offset > 0) return { results: [] }

  try {
    return await searchPages(query)
  } catch (err) {
    console.error('[notion-search] Title search failed:', err.message)

    return { results: [], error: err }
  }
}

export async function searchNotion(query, cursor = null) {
  const offset = parseOffset(cursor)
  const terms = searchTerms(query)
  const [rows, titleSearch] = await Promise.all([searchIndex(terms, offset), searchTitles(query, offset)])

  if (rows.length === 0 && titleSearch.error) throw titleSearch.error

  const hasMore = rows.length > RESULTS_PAGE_SIZE
  const indexed = rows.slice(0, RESULTS_PAGE_SIZE).map(row => toIndexedResult(row, terms))
  const indexedIds = new Set(indexed.map(result => result.id))

  return {
    results: [...indexed, ...titleSearch.results.filter(match => !indexedIds.has(match.id))],
    truncated: hasMore,
    nextCursor: hasMore ? String(offset + RESULTS_PAGE_SIZE) : null,
  }
}
