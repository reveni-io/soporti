const CODE_FENCE = '```'
const PART_BREAK = '\n'
const CODE_BLOCK_RE = /```[\s\S]*?```/g
const INLINE_CODE_RE = /`([^`]*)`/g
const IMAGE_RE = /!\[([^\]]*)\]\([^)]*\)/g
const LINK_RE = /\[([^\]]+)\]\([^)]*\)/g
const URL_RE = /https?:\/\/\S+/g
const HEADING_RE = /^\s{0,3}#{1,6}\s+/gm
const LIST_MARKER_RE = /^\s*(?:[-*+•]|\d+[.)])\s+/gm
const TABLE_RULE_RE = /^[ \t]*\|?[ \t]*:?-{3,}.*$/gm
const TABLE_ROW_RE = /^[ \t]*\|(.*)\|[ \t]*$/gm
const TABLE_CELL_SEPARATOR = '|'
const EMPHASIS_RE = /(\*\*|__|~~|\*)(\S(?:.*?\S)?)\1/g
const QUOTE_RE = /^\s*>\s?/gm
const SPACES_RE = /[ \t]+/g
const BLANK_LINES_RE = /\s*\n\s*/g
const SENTENCE_END_RE = /[.!?…]+["'”’)\]]*(?=\s)|\n+/g
const CLAUSE_END_RE = /[,;:]\s+/g

const SCREEN_ONLY_SEPARATOR_RE = /^[ \t]*-{3,}[ \t]*\r?\n/m

const FIRST_CHUNK_CHARS = 12
const TARGET_CHUNK_CHARS = 260
const MAX_CHUNK_CHARS = 600

function readTableRow(cells) {
  return cells
    .split(TABLE_CELL_SEPARATOR)
    .map(cell => cell.trim())
    .filter(Boolean)
    .join(', ')
}

export function toSpeakableText(markdown) {
  return markdown
    .replace(CODE_BLOCK_RE, ' ')
    .replace(IMAGE_RE, '$1')
    .replace(LINK_RE, '$1')
    .replace(URL_RE, '')
    .replace(INLINE_CODE_RE, '$1')
    .replace(TABLE_RULE_RE, '')
    .replace(TABLE_ROW_RE, (_row, cells) => readTableRow(cells))
    .replace(HEADING_RE, '')
    .replace(LIST_MARKER_RE, '')
    .replace(QUOTE_RE, '')
    .replace(EMPHASIS_RE, '$2')
    .replace(SPACES_RE, ' ')
    .replace(BLANK_LINES_RE, '\n')
    .trim()
}

function openFenceStart(text) {
  const fences = text.split(CODE_FENCE).length - 1
  if (fences % 2 === 0) return text.length

  return text.lastIndexOf(CODE_FENCE)
}

function blankCodeBlocks(text) {
  return text.replace(CODE_BLOCK_RE, block => ' '.repeat(block.length))
}

function lastSentenceEnd(text) {
  let end = -1
  for (const match of blankCodeBlocks(text).matchAll(SENTENCE_END_RE)) end = match.index + match[0].length

  return end
}

function splitLongSentence(sentence) {
  if (sentence.length <= MAX_CHUNK_CHARS) return [sentence]

  const pieces = []
  let rest = sentence
  while (rest.length > MAX_CHUNK_CHARS) {
    const window = rest.slice(0, MAX_CHUNK_CHARS)
    const clauses = [...window.matchAll(CLAUSE_END_RE)]
    const cut = clauses.length > 0 ? clauses.at(-1).index + 1 : window.lastIndexOf(' ')
    const at = cut > 0 ? cut : MAX_CHUNK_CHARS
    pieces.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest) pieces.push(rest)

  return pieces
}

function sentencesOf(text) {
  const sentences = []
  let start = 0
  for (const match of text.matchAll(SENTENCE_END_RE)) {
    const end = match.index + match[0].length
    sentences.push(text.slice(start, end))
    start = end
  }
  sentences.push(text.slice(start))

  return sentences
    .map(sentence => sentence.trim())
    .filter(Boolean)
    .flatMap(splitLongSentence)
}

function groupSentences(sentences, isFirstChunk) {
  const chunks = []
  let current = ''
  for (const sentence of sentences) {
    const limit = chunks.length === 0 && isFirstChunk ? FIRST_CHUNK_CHARS : TARGET_CHUNK_CHARS
    const joined = current ? `${current} ${sentence}` : sentence
    if (current && (current.length >= limit || joined.length > MAX_CHUNK_CHARS)) {
      chunks.push(current)
      current = sentence
    } else {
      current = joined
    }
  }
  if (current) chunks.push(current)

  return chunks
}

export function spokenPart(text) {
  const separator = SCREEN_ONLY_SEPARATOR_RE.exec(text)
  if (!separator) return { text, isComplete: false }

  return { text: text.slice(0, separator.index), isComplete: true }
}

export function takeSpeechChunks(text, consumed, { final = false, isFirstChunk = false } = {}) {
  const pending = text.slice(consumed)
  const speakableEnd = final ? pending.length : lastSentenceEnd(pending.slice(0, openFenceStart(pending)))
  if (speakableEnd <= 0) return { chunks: [], consumed }

  const spoken = toSpeakableText(pending.slice(0, speakableEnd))

  return { chunks: groupSentences(sentencesOf(spoken), isFirstChunk), consumed: consumed + speakableEnd }
}

function partText(part, index, parts) {
  if (part.type !== 'text') return ''

  return index < parts.length - 1 ? `${part.content}${PART_BREAK}` : part.content
}

export function assistantText(message) {
  if (message?.role !== 'assistant') return ''

  return message.parts.map(partText).join('')
}
