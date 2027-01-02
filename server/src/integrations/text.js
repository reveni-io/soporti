const TRAILING_HIGH_SURROGATE_RE = /[\uD800-\uDBFF]$/
const NULL_CHAR = '\u0000'

export function capText(text, limit) {
  const cut = text.slice(0, limit)

  return cut.replace(TRAILING_HIGH_SURROGATE_RE, '')
}

export function stripNullChars(text) {
  return text.replaceAll(NULL_CHAR, '')
}
