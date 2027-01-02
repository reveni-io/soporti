import { FLOW_REFERENCE_PATTERN } from '../../../../../constants.js'

const TRAILING_SPACE_RE = /\s$/
const GAP = ' '
const REFERENCES_RE = new RegExp(FLOW_REFERENCE_PATTERN, 'g')

export function useReferenceInsert({ value, about, onChange }) {
  const text = value ?? ''
  const used = [...new Set(text.match(REFERENCES_RE))].filter(reference => about[reference])

  function handleInsert(reference) {
    const gap = text && !TRAILING_SPACE_RE.test(text) ? GAP : ''

    onChange(`${text}${gap}${reference}`)
  }

  return { text, used, handleInsert }
}
