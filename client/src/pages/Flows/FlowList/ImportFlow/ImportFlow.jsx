import { useState } from 'react'
import ModalFrame from '../../../../common/ModalFrame/ModalFrame.jsx'
import './ImportFlow.css'

const DEFAULT_NAME = 'Imported flow'
const JSON_ROWS = 12
const EXAMPLE = '{ "name": "Legal replies", "graph": { "blocks": [], "lines": [] } }'

function parseFlowJson(text) {
  let parsed

  try {
    parsed = JSON.parse(text)
  } catch {
    return { error: 'That is not valid JSON.' }
  }

  const graph = parsed?.graph ?? parsed

  if (!Array.isArray(graph?.blocks) || !Array.isArray(graph?.lines)) {
    return { error: 'The JSON needs a graph with "blocks" and "lines".' }
  }

  const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : DEFAULT_NAME

  return { value: { name, graph } }
}

export default function ImportFlow({ isBusy, onImport }) {
  const [isOpen, setIsOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  function handleSubmit(event) {
    event.preventDefault()

    const { error: problem, value } = parseFlowJson(text)

    setError(problem ?? null)

    if (!value) return

    setIsOpen(false)
    onImport(value)
  }

  return (
    <>
      <button type="button" className="btn btn--secondary" disabled={isBusy} onClick={() => setIsOpen(true)}>
        Import JSON
      </button>
      {isOpen && (
        <ModalFrame title="Import a flow" className="import-flow" onClose={() => setIsOpen(false)}>
          <form className="import-flow__form" onSubmit={handleSubmit}>
            <p className="import-flow__help">
              Paste the JSON of a flow: its name and its graph, with the blocks and the lines between them. It opens as
              a new flow, off until you turn it on.
            </p>
            <textarea
              className="textarea textarea--code"
              aria-label="Flow JSON"
              rows={JSON_ROWS}
              placeholder={EXAMPLE}
              value={text}
              onChange={event => setText(event.target.value)}
            />
            {error && <p className="alert alert--error">{error}</p>}
            <button type="submit" className="btn btn--primary import-flow__submit" disabled={!text.trim()}>
              Import
            </button>
          </form>
        </ModalFrame>
      )}
    </>
  )
}
