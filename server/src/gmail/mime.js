const CRLF = '\r\n'
const ADDRESS_RE = /(?:"[^"]*"|<[^>]*>|[^,])+/g
const ANGLE_ADDRESS_RE = /<([^>]+)>/
const NAMED_ADDRESS_RE = /^(.*?)\s*<([^>]+)>$/
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
const LINE_BREAKS_RE = /[\r\n]+/g
const SURROUNDING_QUOTES_RE = /^"|"$/g
const NON_ASCII_RE = /[^\x20-\x7e]/
const BASE64_LINE_RE = /.{1,76}/g

export function parseAddressList(value) {
  if (!value) return []

  return (value.match(ADDRESS_RE) || []).map(address => address.trim()).filter(Boolean)
}

export function addressEmail(address) {
  const match = address.match(ANGLE_ADDRESS_RE)

  return (match ? match[1] : address).trim().toLowerCase()
}

export function isEmailAddress(address) {
  return EMAIL_RE.test(addressEmail(address))
}

function singleLine(value) {
  return value.replace(LINE_BREAKS_RE, ' ').trim()
}

function encodeWord(value) {
  if (!NON_ASCII_RE.test(value)) return value

  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
}

function encodeAddress(address) {
  const match = singleLine(address).match(NAMED_ADDRESS_RE)
  if (!match) return singleLine(address)

  const name = match[1].replace(SURROUNDING_QUOTES_RE, '')
  if (!name) return `<${match[2]}>`

  return NON_ASCII_RE.test(name) ? `${encodeWord(name)} <${match[2]}>` : `"${name}" <${match[2]}>`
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
