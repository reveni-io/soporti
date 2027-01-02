import ModalFrame from '../../../../common/ModalFrame/ModalFrame.jsx'
import { useImportFlow } from './hooks/useImportFlow/useImportFlow.js'
import './ImportFlow.css'

const JSON_ROWS = 12

const EXAMPLE = '{ "name": "Legal replies", "graph": { "blocks": [], "lines": [] } }'

export default function ImportFlow({ isBusy, onImport }) {
  const { isOpen, handleOpen, handleClose, text, setText, error, handleImport } = useImportFlow({ onImport })

  function handleSubmit(event) {
    event.preventDefault()
    handleImport()
  }

  function handleTextChange(event) {
    setText(event.target.value)
  }

  return (
    <>
      <button type="button" className="btn btn--secondary btn--sm" disabled={isBusy} onClick={handleOpen}>
        Import JSON
      </button>
      {isOpen && (
        <ModalFrame title="Import a flow" className="import-flow" onClose={handleClose}>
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
              onChange={handleTextChange}
            />
            {error && <p className="alert alert--error">{error}</p>}
            <button type="submit" className="btn btn--primary btn--sm import-flow__submit" disabled={!text.trim()}>
              Import
            </button>
          </form>
        </ModalFrame>
      )}
    </>
  )
}
