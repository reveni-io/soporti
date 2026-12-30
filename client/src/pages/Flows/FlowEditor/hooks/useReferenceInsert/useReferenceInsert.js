const TRAILING_SPACE_RE = /\s$/
const REFERENCES_RE = /@[a-z0-9_]+\.[a-z0-9_]+/g

export function useReferenceInsert({ value, about, onChange }) {
  const text = value ?? ''
  const used = [...new Set(text.match(REFERENCES_RE))].filter(reference => about[reference])

  function insert(reference) {
    const gap = text && !TRAILING_SPACE_RE.test(text) ? ' ' : ''

    onChange(`${text}${gap}${reference}`)
  }

  return { text, used, insert }
}
