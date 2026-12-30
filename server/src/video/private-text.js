const WORD_SEPARATOR_RE = /[^\p{L}\p{N}_-]+/u
const SENTENCE_SEPARATOR_RE = /[.!?:;\n]+/
const GLUE_CHARACTERS = new Set(['-', '_'])
const LETTER_RE = /\p{L}/gu
const CAPITALIZED_RE = /^\p{Lu}\p{Ll}/u
const UPPERCASE_START_RE = /^\p{Lu}/u
const QUOTES = new Set(["'", '"', '`'])
const MULTILINE_QUOTE = '`'
const ESCAPE = '\\'
const LINE_BREAK = '\n'
const COLOR_PREFIX = '#'
const PHRASE_WORDS = 3
const MIN_PHRASE_WORDS = 2
const MIN_WORD_LETTERS = 3
const SKIPPED_KEYS = new Set(['sources'])

function trimGlue(word) {
  let start = 0
  let end = word.length

  while (start < end && GLUE_CHARACTERS.has(word[start])) start += 1
  while (end > start && GLUE_CHARACTERS.has(word[end - 1])) end -= 1

  return word.slice(start, end)
}

function splitWords(text) {
  return text.split(WORD_SEPARATOR_RE).map(trimGlue).filter(Boolean)
}

export function toWords(text) {
  return splitWords(text.toLowerCase())
}

function countLetters(word) {
  return (word.match(LETTER_RE) ?? []).length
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

function isNameWord(word) {
  return UPPERCASE_START_RE.test(word) && countLetters(word) >= MIN_WORD_LETTERS
}

function namesInSentence(sentence) {
  const words = splitWords(sentence)
  const pairs = groupsOf(words, MIN_PHRASE_WORDS).filter((_pair, index) => {
    return CAPITALIZED_RE.test(words[index]) && CAPITALIZED_RE.test(words[index + 1])
  })

  return [...pairs, ...words.slice(1).filter(isNameWord)].map(name => name.toLowerCase())
}

function namesOf(text) {
  return text.split(SENTENCE_SEPARATOR_RE).flatMap(namesInSentence)
}

function phrasesOfProse(text) {
  return [...phrasesOf(text), ...namesOf(text)]
}

function isDistinctiveWord(literal, words) {
  if (words.length !== 1 || literal.trim().startsWith(COLOR_PREFIX)) return false

  return countLetters(words[0]) >= MIN_WORD_LETTERS
}

function phrasesOfLiteral(literal) {
  const words = toWords(literal)

  return isDistinctiveWord(literal, words) ? words : phrasesOf(literal)
}

function scanLiteral(code, start) {
  const quote = code[start]
  let index = start + 1

  while (index < code.length) {
    const character = code[index]

    if (character === quote) return { end: index + 1, value: code.slice(start + 1, index) }
    if (character === LINE_BREAK && quote !== MULTILINE_QUOTE) return { end: index + 1, value: null }

    index += character === ESCAPE ? 2 : 1
  }

  return { end: code.length, value: null }
}

function readLiteralAt(code, index, { literals, blockedUntil }) {
  const quote = code[index]

  if (!QUOTES.has(quote) || index < blockedUntil.get(quote)) return index + 1

  const { end, value } = scanLiteral(code, index)

  if (value === null) {
    blockedUntil.set(quote, end)
    return index + 1
  }

  literals.push(value)
  return end
}

function stringLiterals(code) {
  const state = { literals: [], blockedUntil: new Map([...QUOTES].map(quote => [quote, 0])) }
  let index = 0

  while (index < code.length) index = readLiteralAt(code, index, state)

  return state.literals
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

function unglue(word) {
  return [...word].filter(character => !GLUE_CHARACTERS.has(character)).join('')
}

export function holdsPrivateText(text, privateText) {
  const words = toWords(text)
  const holdsGroup = [1, MIN_PHRASE_WORDS, PHRASE_WORDS].some(size => {
    return groupsOf(words, size).some(group => privateText.has(group))
  })

  return holdsGroup || words.some(word => privateText.has(unglue(word)))
}
