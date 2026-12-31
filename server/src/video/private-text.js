const WORD_SEPARATOR_RE = /[^\p{L}\p{N}_-]+/u
const SENTENCE_SEPARATOR_RE = /[.!?:;\n]+/
const GLUE_CHARACTERS = new Set(['-', '_'])
const LETTER_RE = /\p{L}/gu
const CAPITALIZED_RE = /^\p{Lu}\p{Ll}/u
const UPPERCASE_START_RE = /^\p{Lu}/u
const QUOTES = new Set(["'", '"', '`'])
const MULTILINE_QUOTE = '`'
const ESCAPE = '\\'
const ESCAPE_LENGTH = 2
const SLASH = '/'
const CLASS_START = '['
const CLASS_END = ']'
const NOT_REGEX_SECOND = new Set([SLASH, '*'])
const REGEX_PRECEDERS = new Set([...'(,=:[!&|?{};+-*%<>~^'])
const INLINE_SPACES = new Set([' ', '\t'])
const KEYWORD_BEFORE_REGEX_RE = /(?:^|[^\w$.])(?:return|typeof|case|in|of|void|throw|yield|await|delete|instanceof)$/
const LONGEST_KEYWORD_BEFORE_REGEX = 'instanceof'.length
const LINE_BREAK = '\n'
const LINE_COMMENT = '//'
const BLOCK_COMMENT_START = '/*'
const BLOCK_COMMENT_END = '*/'
const COLOR_PREFIX = '#'
const SINGLE_WORD = 1
const PHRASE_WORDS = 3
const MIN_PHRASE_WORDS = 2
const MIN_WORD_LETTERS = 3
const SKIPPED_KEYS = new Set(['sources'])
const FILE_NAME_PUNCTUATION_RE = /[-_.]/g
const SQUEEZED_OUT_RE = /[^\p{L}\p{N}_-]+/gu
const SQUEEZED_KEY_LENGTH = 12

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

    index += character === ESCAPE ? ESCAPE_LENGTH : 1
  }

  return { end: code.length, value: null }
}

function endOf(code, marker, from) {
  const index = code.indexOf(marker, from)

  return index === -1 ? code.length : index + marker.length
}

function findCommentEnd(code, index) {
  if (code.startsWith(LINE_COMMENT, index)) return endOf(code, LINE_BREAK, index)
  if (code.startsWith(BLOCK_COMMENT_START, index))
    return endOf(code, BLOCK_COMMENT_END, index + BLOCK_COMMENT_START.length)

  return null
}

function followsRegexPreceder(code, index) {
  let before = index - 1

  while (before >= 0 && INLINE_SPACES.has(code[before])) before -= 1

  if (before < 0 || code[before] === LINE_BREAK || REGEX_PRECEDERS.has(code[before])) return true

  return KEYWORD_BEFORE_REGEX_RE.test(code.slice(Math.max(0, before - LONGEST_KEYWORD_BEFORE_REGEX), before + 1))
}

function opensRegex(code, index, blockedUntil) {
  if (code[index] !== SLASH || index < blockedUntil.get(SLASH)) return false
  if (NOT_REGEX_SECOND.has(code[index + 1])) return false

  return followsRegexPreceder(code, index)
}

function scanRegex(code, start) {
  let index = start + 1
  let isInClass = false

  while (index < code.length && code[index] !== LINE_BREAK) {
    const character = code[index]

    if (character === SLASH && !isInClass) return { end: index + 1, isClosed: true }
    if (character === CLASS_START) isInClass = true
    if (character === CLASS_END) isInClass = false

    index += character === ESCAPE ? ESCAPE_LENGTH : 1
  }

  return { end: index, isClosed: false }
}

function skipRegex(code, index, blockedUntil) {
  const { end, isClosed } = scanRegex(code, index)

  if (isClosed) return end

  blockedUntil.set(SLASH, end)

  return index + 1
}

function readLiteralAt(code, index, state) {
  const commentEnd = state.skipsComments ? findCommentEnd(code, index) : null
  const quote = code[index]

  if (commentEnd !== null) return commentEnd
  if (opensRegex(code, index, state.blockedUntil)) return skipRegex(code, index, state.blockedUntil)
  if (!QUOTES.has(quote) || index < state.blockedUntil.get(quote)) return index + 1

  const { end, value } = scanLiteral(code, index)

  if (value === null) {
    state.blockedUntil.set(quote, end)
    state.isUnclosed = true

    return index + 1
  }

  state.literals.push(value)

  return end
}

function stringLiterals(code, { skipsComments }) {
  const blockedUntil = new Map([...QUOTES, SLASH].map(delimiter => [delimiter, 0]))
  const state = { literals: [], blockedUntil, skipsComments, isUnclosed: false }
  let index = 0

  while (index < code.length) index = readLiteralAt(code, index, state)

  return state
}

function readData(data) {
  const withoutComments = stringLiterals(data, { skipsComments: true })
  const withComments = stringLiterals(data, { skipsComments: false })

  return {
    literals: [...withoutComments.literals, ...withComments.literals],
    isReadable: !withoutComments.isUnclosed,
  }
}

function stringsIn(value) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(stringsIn)
  if (!value || typeof value !== 'object') return []

  return Object.entries(value).flatMap(([key, item]) => (SKIPPED_KEYS.has(key) ? [] : stringsIn(item)))
}

function openersOf(prose) {
  const lowercase = new Set(prose.flatMap(splitWords).filter(word => !UPPERCASE_START_RE.test(word)))
  const openers = prose.flatMap(text => text.split(SENTENCE_SEPARATOR_RE)).map(sentence => splitWords(sentence)[0])

  return openers.filter(word => word && isNameWord(word) && !lowercase.has(word.toLowerCase()))
}

function squeeze(text) {
  return text.toLowerCase().replace(SQUEEZED_OUT_RE, '')
}

function indexSqueezed(texts) {
  const index = new Map()
  const squeezed = new Set(texts.map(squeeze))

  for (const text of [...squeezed].filter(item => item.length >= SQUEEZED_KEY_LENGTH)) {
    const key = text.slice(0, SQUEEZED_KEY_LENGTH)

    index.set(key, [...(index.get(key) ?? []), text])
  }

  return index
}

function squeezeTokens(text) {
  const tokens = text.toLowerCase().split(SQUEEZED_OUT_RE).filter(Boolean)
  const squeezed = tokens.join('')
  const tokenEnds = new Int32Array(squeezed.length)
  let end = 0

  for (const token of tokens) {
    tokenEnds.fill(end + token.length, end, end + token.length)
    end += token.length
  }

  return { squeezed, tokenEnds }
}

function holdsSqueezed(text, index) {
  const { squeezed, tokenEnds } = squeezeTokens(text)

  for (let start = 0; start + SQUEEZED_KEY_LENGTH <= squeezed.length; start += 1) {
    const candidates = index.get(squeezed.slice(start, start + SQUEEZED_KEY_LENGTH))
    const isHeld = candidates?.some(candidate => {
      return tokenEnds[start] < start + candidate.length && squeezed.startsWith(candidate, start)
    })

    if (isHeld) return true
  }

  return false
}

export function buildPrivateText({ video, requests, spoken = [], data }) {
  const documents = video.brief.attachments.flatMap(attachment => {
    return [(attachment.name ?? '').replace(FILE_NAME_PUNCTUATION_RE, ' '), attachment.text ?? '']
  })
  const prose = [video.title, video.brief.idea, ...documents, ...stringsIn(video.storyboard), ...requests, ...spoken]
  const { literals, isReadable } = readData(data ?? '')

  const phrases = new Set([...prose.flatMap(phrasesOfProse), ...literals.flatMap(phrasesOfLiteral)])
  const names = new Set(openersOf(prose))

  return { phrases, names, squeezed: indexSqueezed([...phrases, ...names]), isDataReadable: isReadable }
}

function unglue(word) {
  return [...word].filter(character => !GLUE_CHARACTERS.has(character)).join('')
}

export function holdsPrivateText(text, { phrases, names, squeezed }) {
  const words = toWords(text)
  const holdsGroup = [SINGLE_WORD, MIN_PHRASE_WORDS, PHRASE_WORDS].some(size => {
    return groupsOf(words, size).some(group => phrases.has(group))
  })

  if (holdsGroup || words.some(word => phrases.has(unglue(word)))) return true

  return splitWords(text).some(word => names.has(word)) || holdsSqueezed(text, squeezed)
}
