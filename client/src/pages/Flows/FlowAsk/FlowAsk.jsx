import { Link } from 'react-router-dom'
import { FLOW_ASK_QUESTION, FLOW_PASS_PORT, FLOW_WARN_PORT } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import AnswerForm from '../AnswerForm/AnswerForm.jsx'
import { askHeadline, flowRunPath, formatWhen } from '../block-catalog.js'
import { describeAnswer, describeGuardTries, describeNext } from '../ask-text.js'
import { useFlowAsk } from './hooks/useFlowAsk/useFlowAsk.js'
import SendBack from './SendBack/SendBack.jsx'
import './FlowAsk.css'

const GUARD_PASSES = 'passes it'
const GUARD_WARNS = 'warns'
const THEY_WROTE = 'They wrote'
const WROTE = 'wrote'
const NEXT_PANEL_TITLE = 'When you answer'

export default function FlowAsk({ askId, token, onLogout }) {
  const { ask, loading, error, setAsk, reload } = useFlowAsk(token, askId, onLogout)

  if (loading) return <p className="flow-ask__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-ask__notice">{error}</p>

  return (
    <main className="flow-ask">
      <header>
        <h1 className="flow-ask__title">{askHeadline(ask)}</h1>
        <p className="flow-ask__muted">
          <Link to={ROUTES.FLOWS}>{ask.flowName}</Link> stopped here on {formatWhen(ask.createdAt)}
        </p>
      </header>
      <AskBody ask={ask} token={token} onLogout={onLogout} onAnswered={setAsk} onStale={reload} />
      {!ask.answer && ask.canDraftAgain && (
        <SendBack ask={ask} token={token} onLogout={onLogout} onAnswered={setAsk} onStale={reload} />
      )}
      <div className="flow-ask__context">
        {ask.guard && <GuardPanel guard={ask.guard} />}
        <WrotePanel ask={ask} />
        {ask.kind === FLOW_ASK_QUESTION && <NextPanel next={ask.next} />}
      </div>
    </main>
  )
}

function GuardPanel({ guard }) {
  const verdict = guard.passed ? GUARD_PASSES : GUARD_WARNS

  return (
    <section
      className={`flow-ask__panel flow-ask__panel--${guard.passed ? FLOW_PASS_PORT : FLOW_WARN_PORT}`}
      aria-label="The guard"
    >
      <h2 className="flow-ask__panel-title">{`The ${guard.name} guard ${verdict}`}</h2>
      <p className="flow-ask__quote">{describeGuardTries(guard)}</p>
    </section>
  )
}

function WrotePanel({ ask }) {
  if (!ask.wrote && !ask.flowId) return null

  const writer = ask.wrote?.who ? `${ask.wrote.who} ${WROTE}` : THEY_WROTE

  return (
    <section className="flow-ask__panel" aria-label="What started it">
      {ask.wrote && <h2 className="flow-ask__panel-title">{writer}</h2>}
      {ask.wrote && <p className="flow-ask__quote">{ask.wrote.text}</p>}
      {ask.flowId && <Link to={flowRunPath(ask.flowId, ask.runId)}>See every step of this run</Link>}
    </section>
  )
}

function NextPanel({ next }) {
  return (
    <section className="flow-ask__panel" aria-label={NEXT_PANEL_TITLE}>
      <h2 className="flow-ask__panel-title">{NEXT_PANEL_TITLE}</h2>
      <p>{describeNext(next)}</p>
    </section>
  )
}

function AskBody({ ask, token, onLogout, onAnswered, onStale }) {
  if (!ask.answer) {
    return (
      <section className="flow-ask__card" aria-label="Your answer">
        <AnswerForm ask={ask} token={token} onLogout={onLogout} onAnswered={onAnswered} onStale={onStale} />
      </section>
    )
  }

  return (
    <section className="flow-ask__card flow-ask__card--done" role="status">
      <p>{describeAnswer(ask.answer)}</p>
      {(ask.answer.text || ask.answer.note) && <p className="flows__text">{ask.answer.text || ask.answer.note}</p>}
      <Link to={ROUTES.FLOWS}>Back to your flows</Link>
    </section>
  )
}
