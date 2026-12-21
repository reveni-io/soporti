import { useId, useState } from 'react'
import { answerFlowAsk, isUnauthorized } from '../../../services/services.js'
import { formatWhen } from '../block-catalog.js'
import './AnswerForm.css'

const AREA_ROWS = 8
const APPROVAL = 'approval'
const LATE = { approval: 'it counts as a No', question: 'the run stops and tells you' }

export default function AnswerForm({ ask, token, onLogout, onAnswered }) {
  const isApproval = ask.kind === APPROVAL
  const canWrite = !isApproval || ask.isEditable
  const [text, setText] = useState(isApproval ? ask.text : '')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState(null)
  const textId = useId()

  async function handleAnswer(answer) {
    setIsSending(true)

    try {
      const { ask: answered } = await answerFlowAsk(token, ask.id, canWrite ? { ...answer, text } : answer)

      onAnswered(answered)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
      setIsSending(false)
    }
  }

  return (
    <div className="answer-form">
      {canWrite && (
        <label className="answer-form__label" htmlFor={textId}>
          {isApproval ? 'What goes on. You can change it.' : 'Your answer'}
        </label>
      )}
      {canWrite && (
        <textarea
          id={textId}
          className="textarea"
          rows={AREA_ROWS}
          value={text}
          onChange={event => setText(event.target.value)}
        />
      )}
      {!canWrite && <p className="answer-form__box">{ask.text}</p>}
      <div className="answer-form__actions">
        {isApproval && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={isSending}
            onClick={() => handleAnswer({ answer: 'yes' })}
          >
            Yes, go on
          </button>
        )}
        {isApproval && (
          <button
            type="button"
            className="btn btn--secondary"
            disabled={isSending}
            onClick={() => handleAnswer({ answer: 'no' })}
          >
            No
          </button>
        )}
        {!isApproval && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={isSending || !text.trim()}
            onClick={() => handleAnswer({})}
          >
            Answer and go on
          </button>
        )}
      </div>
      {ask.expiresAt && (
        <p className="answer-form__muted">
          With no answer by {formatWhen(ask.expiresAt)}, {LATE[ask.kind]}.
        </p>
      )}
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  )
}
