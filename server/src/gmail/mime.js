const CRLF = '\r\n'
const ADDRESS_RE = /(?:"[^"]*"|<[^>]*>|[^,])+/g
const TRAILING_ADDRESS_RE = /^(.*?)\s*<([^<>]+)>$/
const SINGLE_NAMED_ADDRESS_RE = /^(?:"[^"\\<>]*"|[^"<>,]*?)\s*<[^<>\s,]+>$/
const EMAIL_RE = /^[^\s@<>,"]+@[^\s@<>,"]+\.[^\s@<>,"]+$/
const LINE_BREAKS_RE = /[\r\n]+/g
const QUOTED_RE = /^"[\s\S]*"$/
const ESCAPED_CHAR_RE = /\\(.)/g
const QUOTED_SPECIALS_RE = /["\\]/g
const NON_ASCII_RE = /[^\x20-\x7e]/
const BASE64_LINE_RE = /.{1,76}/g

export function parseAddressList(value) {
  if (!value) return []

  return (value.match(ADDRESS_RE) || []).map(address => address.trim()).filter(Boolean)
}

function singleLine(value) {
  return value.replace(LINE_BREAKS_RE, ' ').trim()
}

function unquote(name) {
  const trimmed = name.trim()
  if (!QUOTED_RE.test(trimmed)) return trimmed

  return trimmed.slice(1, -1).replace(ESCAPED_CHAR_RE, '$1').trim()
}

function splitAddress(address) {
  const value = singleLine(address)
  const match = value.match(TRAILING_ADDRESS_RE)
  if (!match) return { name: '', email: value }

  return { name: unquote(match[1]), email: match[2].trim() }
}

export function addressEmail(address) {
  return splitAddress(address).email.toLowerCase()
}

export function isEmailAddress(address) {
  return EMAIL_RE.test(splitAddress(address).email)
}

export function isSingleAddress(address) {
  const value = address.trim()
  const isOneAddress = SINGLE_NAMED_ADDRESS_RE.test(value) || EMAIL_RE.test(value)

  return isOneAddress && isEmailAddress(value)
}

function encodeWord(value) {
  if (!NON_ASCII_RE.test(value)) return value

  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
}

function encodeName(name) {
  if (NON_ASCII_RE.test(name)) return encodeWord(name)

  return `"${name.replace(QUOTED_SPECIALS_RE, '\\$&')}"`
}

function encodeAddress(address) {
  const { name, email } = splitAddress(address)

  return name ? `${encodeName(name)} <${email}>` : email
}

function encodeAddressList(addresses) {
  return addresses.map(encodeAddress).join(', ')
}

function encodeBody(body) {
  const encoded = Buffer.from(body, 'utf8').toString('base64')

  return (encoded.match(BASE64_LINE_RE) || []).join(CRLF)
}

export function buildRawMessage({ to, cc = [], bcc = [], subject, body, inReplyTo = '', references = '' }) {
  const headers = [
    ['To', encodeAddressList(to)],
    ['Cc', encodeAddressList(cc)],
    ['Bcc', encodeAddressList(bcc)],
    ['Subject', encodeWord(singleLine(subject))],
    ['In-Reply-To', singleLine(inReplyTo)],
    ['References', singleLine(references)],
    ['MIME-Version', '1.0'],
    ['Content-Type', 'text/plain; charset="UTF-8"'],
    ['Content-Transfer-Encoding', 'base64'],
  ]
  const lines = headers.filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`)

  return Buffer.from([...lines, '', encodeBody(body)].join(CRLF), 'utf8').toString('base64url')
}
