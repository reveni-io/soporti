const TAG_RE = /<[^>]+>/g
const LINK_RE = /\[([^\]]*)\]\([^)]*\)/g
const LINE_MARKER_RE = /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ x]\]\s+)?|\d+\.\s+|>\s*)/i
const WHITESPACE_RE = /\s+/g
const DASH_RE = /-/g
const UNKNOWN_TAG = '<unknown'
const MAX_CONTEXT_LENGTH = 80

function plainText(line) {
  return line.replace(TAG_RE, ' ').replace(LINK_RE, '$1').trim().replace(LINE_MARKER_RE, '').replace(WHITESPACE_RE, ' ')
}

function shorten(text) {
  if (text.length <= MAX_CONTEXT_LENGTH) return text

  return `${text.slice(0, MAX_CONTEXT_LENGTH - 1).trimEnd()}…`
}

function isTagOfBlock(line, fragment) {
  return line.includes(UNKNOWN_TAG) && line.toLowerCase().replace(DASH_RE, '').includes(fragment)
}

export function findBlockContext(markdown, blockId) {
  const lines = markdown.split('\n')
  const fragment = `#${blockId.toLowerCase().replace(DASH_RE, '')}`
  const at = lines.findIndex(line => isTagOfBlock(line, fragment))

  if (at < 0) return null

  const before = lines.slice(0, at).reverse().map(plainText).find(Boolean)

  return before ? shorten(before) : null
}
