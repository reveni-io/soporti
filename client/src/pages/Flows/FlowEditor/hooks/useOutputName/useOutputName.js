import { useEffect, useState } from 'react'

const OUTPUT_NAME_RE = /[^a-z0-9_]/g
const VALID_OUTPUT_NAME_RE = /^[a-z][a-z0-9_]{0,29}$/

export function useOutputName({ name, isTaken, onRename }) {
  const [text, setText] = useState(name)
  const [saved, setSaved] = useState(name)
  const isFreedAgain = text !== saved && VALID_OUTPUT_NAME_RE.test(text) && !isTaken(text)

  if (name !== saved) {
    setSaved(name)
    setText(name)
  }

  useEffect(() => {
    if (!isFreedAgain) return

    setSaved(text)
    onRename(text)
  }, [isFreedAgain, text, onRename])

  function handleChange(value) {
    const next = value.toLowerCase().replace(OUTPUT_NAME_RE, '_')

    setText(next)

    if (!VALID_OUTPUT_NAME_RE.test(next) || isTaken(next)) return

    setSaved(next)
    onRename(next)
  }

  return { text, isInvalid: text !== name, handleChange }
}
