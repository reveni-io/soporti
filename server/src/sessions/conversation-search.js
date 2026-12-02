const LIKE_SPECIAL_CHARS_RE = /[\\%_]/g
const WHITESPACE_RE = /\s+/g
const SNIPPET_CONTEXT_CHARS = 40
const SNIPPET_ELLIPSIS = '…'
const EXCERPT_MAX_CHARS = 160
const MARKDOWN_LINK_RE = /!?\[([^\]]*)\]\([^)]*\)/g
const MARKDOWN_SYMBOLS_RE = /[#*`>|~]+/g
const LIST_MARKER_RE = /(^|\n)\s*(?:[-+]|\d+\.)\s+/g
const HEADING_LINE_RE = /^\s*#{1,6}\s.*$/gm

export function toContainsPattern(query) {
  return `%${query.replace(LIKE_SPECIAL_CHARS_RE, '\\$&')}%`
}

export function buildSnippet(text, query) {
  const flat = text.replace(WHITESPACE_RE, ' ').trim()
  const matchIndex = Math.max(flat.toLowerCase().indexOf(query.toLowerCase()), 0)
  const start = Math.max(matchIndex - SNIPPET_CONTEXT_CHARS, 0)
  const end = Math.min(matchIndex + query.length + SNIPPET_CONTEXT_CHARS, flat.length)

  const prefix = start > 0 ? SNIPPET_ELLIPSIS : ''
  const suffix = end < flat.length ? SNIPPET_ELLIPSIS : ''

  return `${prefix}${flat.slice(start, end).trim()}${suffix}`
}

function firstText(parts) {
  const part = (parts || []).find(p => p.type === 'text' && p.content?.trim())
  return part?.content ?? ''
}

function withoutHeadings(text) {
  const body = text.replace(HEADING_LINE_RE, '')

  return body.trim() ? body : text
}

export function buildExcerpt(parts) {
  const flat = withoutHeadings(firstText(parts))
    .replace(MARKDOWN_LINK_RE, '$1')
    .replace(LIST_MARKER_RE, '$1')
    .replace(MARKDOWN_SYMBOLS_RE, '')
    .replace(WHITESPACE_RE, ' ')
    .trim()

  if (!flat) return null
  if (flat.length <= EXCERPT_MAX_CHARS) return flat

  return `${flat.slice(0, EXCERPT_MAX_CHARS).trimEnd()}${SNIPPET_ELLIPSIS}`
}
