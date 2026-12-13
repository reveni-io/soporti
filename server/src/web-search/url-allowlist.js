const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"'|`]+/g
const TRAILING_PUNCTUATION_RE = /[.,;:!?\]}*_]+$/
const WEB_PROTOCOLS = new Set(['http:', 'https:'])

function normalizeUrl(value) {
  if (typeof value !== 'string') return null

  try {
    const url = new URL(value)
    if (!WEB_PROTOCOLS.has(url.protocol)) return null

    url.hash = ''
    return url.href
  } catch {
    return null
  }
}

function countOf(text, character) {
  return text.split(character).length - 1
}

function hasUnbalancedClosingParenthesis(url) {
  return url.endsWith(')') && countOf(url, ')') > countOf(url, '(')
}

function trimTrailingPunctuation(match) {
  let url = match.replace(TRAILING_PUNCTUATION_RE, '')

  while (hasUnbalancedClosingParenthesis(url)) {
    url = url.slice(0, -1).replace(TRAILING_PUNCTUATION_RE, '')
  }

  return url
}

function urlsInText(text) {
  if (typeof text !== 'string') return []

  return (text.match(URL_IN_TEXT_RE) ?? []).map(trimTrailingPunctuation)
}

export function createUrlAllowlist(requestText) {
  const allowed = new Set()

  function allow(urls) {
    for (const url of urls) {
      const normalized = normalizeUrl(url)
      if (normalized) allowed.add(normalized)
    }
  }

  function refused(urls) {
    return urls.filter(url => !allowed.has(normalizeUrl(url)))
  }

  allow(urlsInText(requestText))

  return { allow, refused }
}
