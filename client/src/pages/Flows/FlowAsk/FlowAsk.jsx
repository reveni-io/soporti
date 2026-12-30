import { Link } from 'react-router-dom'
import {
  FLOW_AGAIN_PORT,
  FLOW_ASK_QUESTION,
  FLOW_NO_PORT,
  FLOW_PASS_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
} from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import AnswerForm from '../AnswerForm/AnswerForm.jsx'
import { askHeadline, flowRunPath, formatWhen } from '../block-catalog.js'
import { useFlowAsk } from './hooks/useFlowAsk/useFlowAsk.js'
import SendBack from './SendBack/SendBack.jsx'
import './FlowAsk.css'

const ANSWERED = {
  [FLOW_YES_PORT]: 'You said yes. The flow goes on through Yes.',
  [FLOW_NO_PORT]: 'You said no. The flow goes on through No.',
  text: 'The flow goes on with your answer.',
  late: 'Nobody answered in time.',
  closed: 'The run ended before anyone answered.',
  [FLOW_AGAIN_PORT]: 'Back with the agent. It writes another draft with your note, and you get a new notice.',
  stop: 'You stopped the run here. Nothing was written, and the run stays in Runs.',
}

function describeAnswer(answer) {
  if (answer.late) return ANSWERED.late
  if (answer.closed) return ANSWERED.closed
  if (answer.stop) return ANSWERED.stop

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
      {!ask.answer && ask.canDraftAgain && <SendBack ask={ask} token={token} onLogout={onLogout} onAnswered={setAsk} />}
      <div className="flow-ask__context">
        {ask.guard && <GuardPanel guard={ask.guard} />}
        <WrotePanel ask={ask} />
        {ask.kind === FLOW_ASK_QUESTION && <NextPanel next={ask.next} />}
      </div>
    </main>
  )
}

function describeNext(next) {
  if (next.length === 0) return 'Nothing comes after, so the flow ends here.'

  return `It goes on to ${next.map(title => `“${title}”`).join(' and ')} with what you write.`
}

function describeGuardTries(guard) {
  if (!guard.passed) return `It warns: ${guard.warnings}`
  if (guard.tries === 1) return 'On the first try.'

  return `On try ${guard.tries}. Before, it warned: ${guard.warnings}`
}

function GuardPanel({ guard }) {
  const verdict = guard.passed ? 'passes it' : 'warns'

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

  return (
    <section className="flow-ask__panel" aria-label="What started it">
      {ask.wrote && (
        <h2 className="flow-ask__panel-title">{ask.wrote.who ? `${ask.wrote.who} wrote` : 'They wrote'}</h2>
      )}
      {ask.wrote && <p className="flow-ask__quote">{ask.wrote.text}</p>}
      {ask.flowId && <Link to={flowRunPath(ask.flowId, ask.runId)}>See every step of this run</Link>}
    </section>
  )
}

function NextPanel({ next }) {
  return (
    <section className="flow-ask__panel" aria-label="When you answer">
      <h2 className="flow-ask__panel-title">When you answer</h2>
      <p>{describeNext(next)}</p>
    </section>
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
      {(ask.answer.text || ask.answer.note) && <p className="flow-text">{ask.answer.text || ask.answer.note}</p>}
      <Link to={ROUTES.FLOWS}>Back to your flows</Link>
    </section>
  )
}
