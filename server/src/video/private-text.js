const WORD_SEPARATOR_RE = /[^\p{L}\p{N}_-]+/u
const WORD_EDGES_RE = /^[_-]+|[_-]+$/g
const LETTER_RE = /\p{L}/gu
const CAPITALIZED_RE = /^\p{Lu}\p{Ll}/u
const STRING_LITERAL_RE = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g
const COLOR_PREFIX = '#'
const PHRASE_WORDS = 3
const MIN_PHRASE_WORDS = 2
const MIN_WORD_LETTERS = 3
const SKIPPED_KEYS = new Set(['sources'])

function splitWords(text) {
  return text
    .split(WORD_SEPARATOR_RE)
    .map(word => word.replace(WORD_EDGES_RE, ''))
    .filter(Boolean)
}

function toWords(text) {
  return splitWords(text.toLowerCase())
}

function groupsOf(words, size) {
  const starts = words.slice(0, Math.max(0, words.length - size + 1))

  return starts.map((_word, index) => words.slice(index, index + size).join(' '))
}

function phrasesOf(text) {
  const words = toWords(text)

  if (words.length < MIN_PHRASE_WORDS) return []

  return groupsOf(words, Math.min(PHRASE_WORDS, words.length))
}

function namesOf(text) {
  const words = splitWords(text)

  return groupsOf(words, MIN_PHRASE_WORDS)
    .filter((_pair, index) => CAPITALIZED_RE.test(words[index]) && CAPITALIZED_RE.test(words[index + 1]))
    .map(pair => pair.toLowerCase())
}

function phrasesOfProse(text) {
  return [...phrasesOf(text), ...namesOf(text)]
}

function isDistinctiveWord(literal, words) {
  if (words.length !== 1 || literal.trim().startsWith(COLOR_PREFIX)) return false

  return (words[0].match(LETTER_RE) ?? []).length >= MIN_WORD_LETTERS
}

function phrasesOfLiteral(literal) {
  const words = toWords(literal)

  return isDistinctiveWord(literal, words) ? words : phrasesOf(literal)
}

function stringLiterals(code) {
  return [...code.matchAll(STRING_LITERAL_RE)].map(match => match[1] ?? match[2] ?? match[3])
}

function stringsIn(value) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(stringsIn)
  if (!value || typeof value !== 'object') return []

  return Object.entries(value).flatMap(([key, item]) => (SKIPPED_KEYS.has(key) ? [] : stringsIn(item)))
}

export function buildPrivateText({ video, requests, data }) {
  const documents = video.brief.attachments.map(attachment => attachment.text ?? '')
  const prose = [video.title, video.brief.idea, ...documents, ...stringsIn(video.storyboard), ...requests]

  return new Set([...prose.flatMap(phrasesOfProse), ...stringLiterals(data ?? '').flatMap(phrasesOfLiteral)])
}

export function holdsPrivateText(text, privateText) {
  const words = toWords(text)

  return [1, MIN_PHRASE_WORDS, PHRASE_WORDS].some(size => groupsOf(words, size).some(group => privateText.has(group)))
}
