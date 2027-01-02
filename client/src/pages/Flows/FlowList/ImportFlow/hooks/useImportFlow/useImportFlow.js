import { useState } from 'react'

const DEFAULT_NAME = 'Imported flow'
const INVALID_JSON = 'That is not valid JSON.'
const MISSING_GRAPH = 'The JSON needs a graph with "blocks" and "lines".'

function parseFlowJson(text) {
  let parsed

  try {
    parsed = JSON.parse(text)
  } catch {
    return { error: INVALID_JSON }
  }

  const graph = parsed?.graph ?? parsed

  if (!Array.isArray(graph?.blocks) || !Array.isArray(graph?.lines)) {
    return { error: MISSING_GRAPH }
  }

  const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : DEFAULT_NAME

  return { value: { name, graph } }
}

export function useImportFlow({ onImport }) {
  const [isOpen, setIsOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  function handleOpen() {
    setIsOpen(true)
  }

  function handleClose() {
    setIsOpen(false)
  }

  function handleImport() {
    const { error: problem, value } = parseFlowJson(text)

    setError(problem ?? null)

    if (!value) return

    setIsOpen(false)
    onImport(value)
  }

  return { isOpen, handleOpen, handleClose, text, setText, error, handleImport }
}
