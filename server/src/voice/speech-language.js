const SPANISH_WORDS = vocabulary(
  'el los las del y está están estoy muy también hay hola gracias puedes puedo tienes tiene tengo dónde qué cómo cuál vale esto eso ya sí pero usted ahora aquí'
)
const ENGLISH_WORDS = vocabulary(
  "the and of to it that for you with are this be have not from they can which we your there what would yes hello thanks please here it's i'm don't"
)
const SPANISH_MARK_RE = /[ñ¿¡]/gu
const WORD_RE = /[\p{L}']+/gu
const CURLY_APOSTROPHE_RE = /’/g

function vocabulary(words) {
  return new Set(words.split(' '))
}

function countIn(words, known) {
  return words.filter(word => known.has(word)).length
}

export function detectLanguage(text) {
  const lower = String(text ?? '')
    .toLowerCase()
    .replace(CURLY_APOSTROPHE_RE, "'")
  const words = lower.match(WORD_RE) ?? []
  const spanish = countIn(words, SPANISH_WORDS) + (lower.match(SPANISH_MARK_RE) ?? []).length
  const english = countIn(words, ENGLISH_WORDS)

  if (spanish > english) return 'es'
  if (english > spanish) return 'en'

  return null
}
