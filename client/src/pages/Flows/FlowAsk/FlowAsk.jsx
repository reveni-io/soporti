import { Link } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import AnswerForm from '../AnswerForm/AnswerForm.jsx'
import { askHeadline, formatWhen } from '../block-catalog.js'
import { useFlowAsk } from './hooks/useFlowAsk/useFlowAsk.js'
import './FlowAsk.css'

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
  if (!ask.answer) {
    return (
      <section className="flow-ask__card" aria-label="Your answer">
        <AnswerForm ask={ask} token={token} onLogout={onLogout} onAnswered={onAnswered} />
      </section>
    )
  }

  return (
    <section className="flow-ask__card flow-ask__card--done" role="status">
      <p>{describeAnswer(ask.answer)}</p>
      {ask.answer.text && <p className="flow-ask__box">{ask.answer.text}</p>}
      <Link to={ROUTES.FLOWS}>Back to your flows</Link>
    </section>
  )
}
