const VOCABULARIES = {
  es: vocabulary(
    'el la los las de del que y en un una es por para con se su lo te me al como más pero muy está están hay sí ya también qué cómo hola gracias esto eso algo yo ahora bueno cuando donde puedo puedes usted ustedes tiene tengo hacer aquí'
  ),
  en: vocabulary(
    "the and of to in is it that for you with on are this be at have not from they can an which we your there what would yes hello thanks please here i it's i'm don't was will so my just get give let know now right sure moment check back some all about how when where who why if or but out up been were did does by them their our us time look one need help"
  ),
  fr: vocabulary(
    'le la les des de du un une et est en que qui pas pour dans sur avec ce il elle nous vous je au aux ne sont mais'
  ),
  pt: vocabulary(
    'o a os as de do da dos das um uma e é em no na que não com para por mais muito você está são obrigado'
  ),
  it: vocabulary('il lo la gli le di del della un una e è in che non per con si sono ma anche questo'),
  de: vocabulary('der die das und ist nicht ein eine zu den von mit sich auf für ich sie es im dem'),
}
const LANGUAGE_MARKS = { es: /[ñ¿¡]/gu, pt: /[ãõ]/gu }
const DETECTED_LANGUAGES = new Set(['es', 'en'])
const WORD_RE = /[\p{L}']+/gu
const CURLY_APOSTROPHE_RE = /’/g

function vocabulary(words) {
  return new Set(words.split(' '))
}

function score(language, words, text) {
  const known = words.filter(word => VOCABULARIES[language].has(word)).length
  const marks = LANGUAGE_MARKS[language] ? (text.match(LANGUAGE_MARKS[language]) ?? []).length : 0

  return known + marks
}

export function detectLanguage(text) {
  const lower = String(text ?? '')
    .toLowerCase()
    .replace(CURLY_APOSTROPHE_RE, "'")
  const words = lower.match(WORD_RE) ?? []
  const [best, runnerUp] = Object.keys(VOCABULARIES)
    .map(language => ({ language, points: score(language, words, lower) }))
    .sort((a, b) => b.points - a.points)

  if (best.points === 0 || best.points === runnerUp.points) return null
  if (!DETECTED_LANGUAGES.has(best.language)) return null

  return best.language
}
