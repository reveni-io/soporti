import { useId, useState } from 'react'
import { FLOW_AGAIN_PORT } from '../../../../constants.js'
import { useAnswerAsk } from '../../hooks/useAnswerAsk/useAnswerAsk.js'
import './SendBack.css'

const FLOW_NOTE_MAX_LENGTH = 1000

export default function SendBack({ ask, token, onLogout, onAnswered, onStale }) {
  const [note, setNote] = useState('')
  const { answer, isSending, error } = useAnswerAsk({ token, onLogout, onAnswered, onStale })
  const noteId = useId()

  function handleSubmit(event) {
    event.preventDefault()
    answer(ask.id, { port: FLOW_AGAIN_PORT, note })
  }

  function handleNoteChange(event) {
    setNote(event.target.value)
  }

  return (
    <form className="send-back" aria-label="Ask for another draft" onSubmit={handleSubmit}>
      <label className="send-back__label" htmlFor={noteId}>
        Or send it back with a note
      </label>
      <div className="send-back__row">
        <input
          id={noteId}
          className="input send-back__input"
          maxLength={FLOW_NOTE_MAX_LENGTH}
          placeholder="Shorter, and offer a call"
          value={note}
          onChange={handleNoteChange}
        />
        <button type="submit" className="btn btn--secondary btn--sm" disabled={isSending || !note.trim()}>
          Draft it again
        </button>
      </div>
      {error && <p className="alert alert--error">{error}</p>}
    </form>
  )
}
