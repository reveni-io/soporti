import { useId, useState } from 'react'
import { FLOW_ASK_APPROVAL, FLOW_ASK_QUESTION, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../constants.js'
import { formatWhen } from '../block-catalog.js'
import { useAnswerAsk } from '../hooks/useAnswerAsk/useAnswerAsk.js'
import './AnswerForm.css'

const AREA_ROWS = 8

const LATE = { [FLOW_ASK_APPROVAL]: 'it counts as a No', [FLOW_ASK_QUESTION]: 'the run stops and tells you' }

const APPROVAL_LABEL = 'What goes on. You can change it.'
const ANSWER_LABEL = 'Your answer'
const QUESTION_HELP = 'Write it as you would tell a colleague. The next blocks use it as it is.'

export default function AnswerForm({ ask, token, onLogout, onAnswered, onStale }) {
  const isApproval = ask.kind === FLOW_ASK_APPROVAL
  const canWrite = !isApproval || ask.isEditable
  const [text, setText] = useState(isApproval ? ask.text : '')
  const { answer: send, isSending, error } = useAnswerAsk({ token, onLogout, onAnswered, onStale })
  const textId = useId()

  function handleAnswer(answer) {
    send(ask.id, { ...answer, text, isEditable: canWrite })
  }

  function handleTextChange(event) {
    setText(event.target.value)
  }

  const label = isApproval ? APPROVAL_LABEL : ANSWER_LABEL

  return (
    <div className="answer-form">
      {canWrite && (
        <label className="answer-form__label" htmlFor={textId}>
          {label}
        </label>
      )}
      {canWrite && (
        <textarea id={textId} className="textarea" rows={AREA_ROWS} value={text} onChange={handleTextChange} />
      )}
      {!isApproval && <p className="answer-form__muted">{QUESTION_HELP}</p>}
      {!canWrite && <p className="flows__text">{ask.text}</p>}
      <div className="answer-form__actions">
        {isApproval && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer({ port: FLOW_YES_PORT })}
          >
            Yes, go on
          </button>
        )}
        {isApproval && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer({ port: FLOW_NO_PORT })}
          >
            No
          </button>
        )}
        {!isApproval && (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={isSending || !text.trim()}
            onClick={() => handleAnswer({})}
          >
            Answer and go on
          </button>
        )}
        {!isApproval && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer({ stop: true })}
          >
            Stop here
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
