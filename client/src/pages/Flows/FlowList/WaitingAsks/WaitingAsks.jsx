import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FLOW_ASK_APPROVAL } from '../../../../constants.js'
import { askHeadline, flowAskPath, formatWhen } from '../../block-catalog.js'
import { useAnswerAsk } from '../../hooks/useAnswerAsk/useAnswerAsk.js'
import './WaitingAsks.css'

const SAID = { yes: 'You said yes. The flow goes on through Yes.', no: 'You said no. The flow goes on through No.' }

export default function WaitingAsks({ asks, error, token, onLogout }) {
  if (error) return <p className="alert alert--error">{error}</p>
  if (asks.length === 0) return null

  return (
    <section className="waiting-asks" aria-label="Waiting for you">
      <h2 className="flow-list__subtitle">Waiting for you</h2>
      <ul className="waiting-asks__list">
        {asks.map(ask => (
          <WaitingAsk key={ask.id} ask={ask} token={token} onLogout={onLogout} />
        ))}
      </ul>
    </section>
  )
}

function WaitingAsk({ ask, token, onLogout }) {
  const [said, setSaid] = useState(null)
  const { answer, isSending, error } = useAnswerAsk({
    token,
    onLogout,
    onAnswered: answered => setSaid(SAID[answered.answer.port]),
  })
  const isApproval = ask.kind === FLOW_ASK_APPROVAL

  function handleAnswer(port) {
    answer(ask.id, ask.isEditable ? { answer: port, text: ask.text } : { answer: port })
  }

  return (
    <li className="waiting-asks__item">
      <div className="waiting-asks__text">
        <span className="flow-list__meta">
          {ask.flowName}, {formatWhen(ask.createdAt)}
        </span>
        <Link className="flow-list__name" to={flowAskPath(ask.id)}>
          {askHeadline(ask)}
        </Link>
        {isApproval && <span className="waiting-asks__excerpt">{ask.text}</span>}
        {error && <span className="alert alert--error">{error}</span>}
      </div>
      {said && (
        <p className="waiting-asks__said" role="status">
          {said}
        </p>
      )}
      {!said && isApproval && (
        <div className="waiting-asks__actions">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer('yes')}
          >
            Yes
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isSending}
            onClick={() => handleAnswer('no')}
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
