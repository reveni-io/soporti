import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FLOW_ASK_APPROVAL, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../../../constants.js'
import { askHeadline, flowAskPath, formatWhen } from '../../../block-catalog.js'
import { useAnswerAsk } from '../../../hooks/useAnswerAsk/useAnswerAsk.js'
import { describeAnswer } from '../../../ask-text.js'
import './WaitingAsk.css'

export default function WaitingAsk({ ask, token, onLogout, onStale }) {
  const [said, setSaid] = useState(null)
  const { answer, isSending, error } = useAnswerAsk({
    token,
    onLogout,
    onAnswered: handleAnswered,
    onStale,
  })
  const isApproval = ask.kind === FLOW_ASK_APPROVAL

  function handleAnswer(port) {
    answer(ask.id, { port, text: ask.text, isEditable: ask.isEditable })
  }

  function handleAnswered(answered) {
    setSaid(describeAnswer(answered.answer))
  }

  return (
    <li className="waiting-ask">
      <div className="waiting-ask__text">
        <Link className="waiting-ask__name" to={flowAskPath(ask.id)}>
          {askHeadline(ask)}
        </Link>
        <span className="waiting-ask__meta">
          {ask.flowName}, {formatWhen(ask.createdAt)}
        </span>
        {isApproval && <span className="waiting-ask__excerpt">{ask.text}</span>}
        {error && <span className="alert alert--error">{error}</span>}
      </div>
      {said && (
        <p className="waiting-ask__said" role="status">
          {said}
        </p>
      )}
      {!said && isApproval && (
        <div className="waiting-ask__actions">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer(FLOW_YES_PORT)}
          >
            Yes
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer(FLOW_NO_PORT)}
          >
            No
          </button>
        </div>
      )}
      {!isApproval && (
        <Link className="btn btn--secondary btn--sm" to={flowAskPath(ask.id)}>
          Answer
        </Link>
      )}
    </li>
  )
}
