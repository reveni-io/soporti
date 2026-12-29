const REFERENCE_RE = /(?<![\w.])@([a-z][a-z0-9_]{0,29})\.([a-z][a-z0-9_]{0,29})/g

export function usesReferences(text) {
  return text.search(REFERENCE_RE) !== -1
}

export function fillReferences(text, { refs, outputs }) {
  return text.replace(REFERENCE_RE, (match, ref, field) => {
    if (!refs.includes(ref)) return match

    return String(outputs[ref]?.[field] ?? '')
  })
}
