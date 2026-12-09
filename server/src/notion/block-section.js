const TAG_RE = /<[^>]+>/g
const LINK_RE = /\[([^\]]*)\]\([^)]*\)/g
const MARKDOWN_HEADING_RE = /^#{1,6}\s+(.*)$/
const HEADING_TAG_RE = /^<(?:h[1-6]\b|toggle\b[^>]*\bheading=")[^>]*>(.*)$/
const WHITESPACE_RE = /\s+/g
const DASH_RE = /-/g
const UNKNOWN_TAG = '<unknown'
const MAX_SECTION_LENGTH = 80

function plainText(text) {
  return text.replace(TAG_RE, ' ').replace(LINK_RE, '$1').replace(WHITESPACE_RE, ' ').trim()
}

function shorten(text) {
  if (text.length <= MAX_SECTION_LENGTH) return text

  return `${text.slice(0, MAX_SECTION_LENGTH - 1).trimEnd()}…`
}

function isTagOfBlock(line, fragment) {
  return line.includes(UNKNOWN_TAG) && line.toLowerCase().replace(DASH_RE, '').includes(fragment)
}

function headingAt(lines, index) {
  const line = lines[index].trim()
  const markdownHeading = line.match(MARKDOWN_HEADING_RE)

  if (markdownHeading) return plainText(markdownHeading[1])

  const headingTag = line.match(HEADING_TAG_RE)

  if (!headingTag) return ''

  return plainText(headingTag[1]) || plainText(lines[index + 1] ?? '')
}

export function findBlockSection(markdown, blockId) {
  const lines = markdown.split('\n')
  const fragment = `#${blockId.toLowerCase().replace(DASH_RE, '')}`
  const at = lines.findIndex(line => isTagOfBlock(line, fragment))

  if (at < 0) return null

  for (let index = at - 1; index >= 0; index -= 1) {
    const heading = headingAt(lines, index)

    if (heading) return shorten(heading)
  }

  return null
}
