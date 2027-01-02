import { FLOW_REFERENCE_PATTERN } from '../constants.js'

const REFERENCE_RE = new RegExp(`(?<![\\w.])${FLOW_REFERENCE_PATTERN}`, 'g')

export function usesReferences(text) {
  return text.search(REFERENCE_RE) !== -1
}

export function listReferences(text) {
  return [...text.matchAll(REFERENCE_RE)].map(([, ref, field]) => ({ ref, field }))
}

export function fillReferences(text, { refs, outputs, quote = null }) {
  return text.replace(REFERENCE_RE, (match, ref, field) => {
    if (!refs.includes(ref)) return match

    const value = String(outputs[ref]?.[field] ?? '')

    return quote ? quote({ ref, field, value }) : value
  })
}
