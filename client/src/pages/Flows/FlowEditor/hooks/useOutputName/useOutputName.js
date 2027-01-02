import { useEffect, useState } from 'react'
import { FLOW_NAME_PATTERN } from '../../../../../constants.js'

const OUTPUT_NAME_RE = /[^a-z0-9_]/g
const OUTPUT_NAME_FILLER = '_'
const VALID_OUTPUT_NAME_RE = new RegExp(`^${FLOW_NAME_PATTERN}$`)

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
    const next = value.toLowerCase().replace(OUTPUT_NAME_RE, OUTPUT_NAME_FILLER)

    setText(next)

    if (!VALID_OUTPUT_NAME_RE.test(next) || isTaken(next)) return

    setSaved(next)
    onRename(next)
  }

  return { text, isInvalid: text !== name, handleChange }
}
