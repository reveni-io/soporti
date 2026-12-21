import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import { answerFlowAsk, isUnauthorized } from '../../../services/services.js'
import { askHeadline, formatWhen } from '../block-catalog.js'
import { useFlowAsk } from './hooks/useFlowAsk/useFlowAsk.js'
import './FlowAsk.css'

const AREA_ROWS = 8
const APPROVAL = 'approval'
const LATE = { approval: 'it counts as a No', question: 'the flow stops and tells you' }
const ANSWERED = {
  yes: 'You said yes. The flow goes on through Yes.',
  no: 'You said no. The flow goes on through No.',
  text: 'The flow goes on with your answer.',
  late: 'Nobody answered in time.',
}

function describeAnswer(answer) {
  if (answer.late) return ANSWERED.late

  return ANSWERED[answer.port] ?? ANSWERED.text
}

export default function FlowAsk({ askId, token, onLogout }) {
  const { ask, loading, error, setAsk } = useFlowAsk(token, askId, onLogout)

  if (loading) return <p className="flow-ask__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-ask__notice">{error}</p>

  return (
    <main className="flow-ask">
      <header>
        <p className="flow-ask__muted">
          <Link to={ROUTES.FLOWS}>{ask.flowName}</Link> stopped here on {formatWhen(ask.createdAt)}
        </p>
        <h1 className="flow-ask__title">{askHeadline(ask)}</h1>
      </header>
      <AskBody ask={ask} token={token} onLogout={onLogout} onAnswered={setAsk} />
    </main>
  )
}

function AskBody({ ask, token, onLogout, onAnswered }) {
  if (!ask.answer) return <AnswerForm ask={ask} token={token} onLogout={onLogout} onAnswered={onAnswered} />

  return (
    <section className="flow-ask__card flow-ask__card--done" role="status">
      <p>{describeAnswer(ask.answer)}</p>
      {ask.answer.text && <p className="flow-ask__box">{ask.answer.text}</p>}
      <Link to={ROUTES.FLOWS}>Back to your flows</Link>
    </section>
  )
}

function AnswerForm({ ask, token, onLogout, onAnswered }) {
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
    <section className="flow-ask__card" aria-label="Your answer">
      {canWrite && (
        <label className="flow-ask__label" htmlFor={textId}>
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
      {!canWrite && <p className="flow-ask__box">{ask.text}</p>}
      <div className="flow-ask__actions">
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
        <p className="flow-ask__muted">
          With no answer by {formatWhen(ask.expiresAt)}, {LATE[ask.kind]}.
        </p>
      )}
      {error && <p className="alert alert--error">{error}</p>}
    </section>
  )
}
