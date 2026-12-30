import { FLOW_VIEW_RUNS } from '../../../constants.js'
import FlowHeader from '../FlowHeader/FlowHeader.jsx'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import { useSourceNames } from '../hooks/useSourceNames/useSourceNames.js'
import { useFlowRuns } from './hooks/useFlowRuns/useFlowRuns.js'
import { useRunSelection } from './hooks/useRunSelection/useRunSelection.js'
import GoOn from './GoOn/GoOn.jsx'
import RunNow from './RunNow/RunNow.jsx'
import RunDiagram from './RunDiagram/RunDiagram.jsx'
import { formatWhen } from '../block-catalog.js'
import {
  describeNotReached,
  describeRunning,
  describeStep,
  describeTime,
  findAgentOfStep,
  formatValues,
  markRun,
  runStatus,
  runTitle,
} from '../run-summary.js'
import './FlowRuns.css'

const STEP_DETAIL_LABEL = 'What the block got and gave'
const MISSING_RUN =
  'The run that link opens is not in this list: tests and older runs are left out. This is the newest one.'

export default function FlowRuns({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)
  const {
    runs,
    graph: flowGraph,
    loading: runsLoading,
    error: runsError,
    reload,
  } = useFlowRuns(token, flowId, onLogout)
  const { describeSources } = useSourceNames(token, onLogout)
  const selection = useRunSelection({ runs, reload })
  const { run } = selection
  const graph = run?.graph ?? flowGraph

  if (loading || runsLoading) return <p className="flow-runs__wait">Loading...</p>
  if (error) return <p className="alert alert--error flow-runs__notice">{error}</p>

  return (
    <div className="flow-runs">
      <FlowHeader flowId={flow.id} current={FLOW_VIEW_RUNS} token={token} onLogout={onLogout}>
        <h1 className="flow-runs__name">{flow.name}</h1>
        <span className="flow-runs__muted">{describeRunning(flow)}</span>
        <RunNow flow={flow} token={token} onLogout={onLogout} onStarted={selection.takeStarted} />
      </FlowHeader>
      {runsError && <p className="alert alert--error flow-runs__notice">{runsError}</p>}
      {selection.isPickedMissing && <p className="note flow-runs__notice">{MISSING_RUN}</p>}
      <RunBody
        runs={runs}
        run={run}
        step={selection.step}
        graph={graph}
        hasRunsError={Boolean(runsError)}
        describeSources={describeSources}
        onPickRun={selection.pickRun}
        onPickStep={selection.pickStep}
        onPickBlock={selection.pickBlock}
      >
        {run && (
          <GoOn
            key={run.id}
            flowId={flow.id}
            run={run}
            graph={flowGraph}
            token={token}
            onLogout={onLogout}
            onStarted={selection.takeStarted}
            onStale={reload}
          />
        )}
      </RunBody>
    </div>
  )
}

function RunBody({
  runs,
  run,
  step,
  graph,
  hasRunsError,
  describeSources,
  onPickRun,
  onPickStep,
  onPickBlock,
  children,
}) {
  if (!run && hasRunsError) return null
  if (!run) return <p className="flow-runs__wait">No runs yet. Run it now, or turn it on and it runs on its own.</p>

  const { blocks } = graph
  const steps = run.steps ?? []
  const status = runStatus(run)
  const notReached = describeNotReached(run, blocks)

  return (
    <div className="flow-runs__body">
      <nav className="flow-runs__list" aria-label="Runs">
        {runs.map(other => (
          <button
            key={other.id}
            type="button"
            className="flow-runs__run"
            aria-pressed={other.id === run.id}
            onClick={() => onPickRun(other.id)}
          >
            <b className="flow-runs__one">{runTitle(other)}</b>
            <span className={`flow-runs__one flow-runs__state flow-runs__state--${runStatus(other).tone}`}>
              {runStatus(other).label}
            </span>
            <span className="flow-runs__when">{formatWhen(other.startedAt)}</span>
          </button>
        ))}
      </nav>
      <section className="flow-runs__steps" aria-label="Steps">
        <h2 className="flow-runs__title">{runTitle(run)}</h2>
        <p className={`flow-runs__state flow-runs__state--${status.tone}`}>{status.label}</p>
        {children}
        <RunDiagram key={`diagram-${run.id}`} graph={graph} marks={markRun(run)} onPickBlock={onPickBlock} />
        {steps.length === 0 && <p className="flow-runs__muted">No block has finished yet.</p>}
        {steps.map((ran, index) => {
          const shown = describeStep(ran, blocks)

          return (
            <StepButton
              key={`${ran.blockId}-${index}`}
              title={shown.title}
              told={shown.told}
              time={describeTime(ran)}
              isPicked={ran === step}
              onPick={() => onPickStep(index)}
            />
          )
        })}
        {notReached && <p className="flow-runs__muted">{notReached}</p>}
      </section>
      <StepDetail step={step} blocks={blocks} describeSources={describeSources} />
    </div>
  )
}

function StepButton({ title, told, time, isPicked, onPick }) {
  return (
    <button type="button" className="flow-runs__step" aria-pressed={isPicked} onClick={onPick}>
      <b>{title}</b>
      {told && <span className="flow-runs__one flow-runs__told">{told}</span>}
      {time && <span className="flow-runs__told">{time}</span>}
    </button>
  )
}

function StepDetail({ step, blocks, describeSources }) {
  if (!step) return <aside className="flow-runs__values flow-runs__values--empty" aria-label={STEP_DETAIL_LABEL} />

  const agent = findAgentOfStep(step, blocks)

  return (
    <aside className="flow-runs__values" aria-label={STEP_DETAIL_LABEL}>
      <h2 className="flow-runs__title">{describeStep(step, blocks).title}</h2>
      {step.got && <p className="flow-runs__label">Got</p>}
      {step.got && <pre className="flow-values">{step.got}</pre>}
      {agent && <p className="flow-runs__label">Looked at</p>}
      {agent && <p>{describeSources(agent.values?.sources ?? [])}</p>}
      <p className="flow-runs__label">{step.error ? 'Error' : 'Gave'}</p>
      <pre className="flow-values">{step.error ?? formatValues(step.values)}</pre>
    </aside>
  )
}
