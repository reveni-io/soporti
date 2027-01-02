import { useState } from 'react'

function acceptsAnyText() {
  return true
}

export function useCheckedText({ value, isValid = acceptsAnyText, onChange }) {
  const kept = value ?? ''
  const [text, setText] = useState(kept)
  const [saved, setSaved] = useState(kept)

  if (kept !== saved) {
    setSaved(kept)
    setText(kept)
  }

  function handleChange(next) {
    setText(next)

    if (!isValid(next)) return

    setSaved(next)
    onChange(next)
  }

  return { text, isInvalid: text !== kept, handleChange }
}
