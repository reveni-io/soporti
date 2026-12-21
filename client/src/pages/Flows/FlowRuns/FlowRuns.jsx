import { useState } from 'react'
import FlowHeader from '../FlowHeader/FlowHeader.jsx'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import { useSourceNames } from '../hooks/useSourceNames/useSourceNames.js'
import { useFlowRuns } from './hooks/useFlowRuns/useFlowRuns.js'
import GoOn from './GoOn/GoOn.jsx'
import RunNow from './RunNow/RunNow.jsx'
import { formatWhen } from '../block-catalog.js'
import {
  describeNotReached,
  describeRunning,
  describeStep,
  formatTook,
  formatValues,
  runStatus,
  runTitle,
} from './run-summary.js'
import './FlowRuns.css'

export default function FlowRuns({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)
  const { runs, error: runsError, reload } = useFlowRuns(token, flowId, onLogout)
  const { nameOf } = useSourceNames(token, onLogout)
  const [pickedRunId, setPickedRunId] = useState(null)
  const [pickedStep, setPickedStep] = useState(0)

  if (loading) return <p className="flow-runs__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-runs__muted">{error}</p>

  const run = runs.find(other => other.id === pickedRunId) ?? runs[0] ?? null

  function handlePickRun(id) {
    setPickedRunId(id)
    setPickedStep(0)
  }

  async function handleStarted(started) {
    await reload()
    handlePickRun(started.id)
  }

  return (
    <div className="flow-runs">
      <FlowHeader flowId={flow.id} current="runs" token={token} onLogout={onLogout}>
        <h1 className="flow-runs__name">{flow.name}</h1>
        <span className="flow-runs__muted">{describeRunning(flow)}</span>
        <RunNow flow={flow} token={token} onLogout={onLogout} onStarted={handleStarted} />
      </FlowHeader>
      {runsError && <p className="alert alert--error flow-runs__notice">{runsError}</p>}
      <RunBody
        runs={runs}
        run={run}
        blocks={flow.graph.blocks}
        stepIndex={pickedStep}
        nameOf={nameOf}
        onPickRun={handlePickRun}
        onPickStep={setPickedStep}
      >
        {run && <GoOn flow={flow} run={run} token={token} onLogout={onLogout} onStarted={handleStarted} />}
      </RunBody>
    </div>
  )
}

function RunBody({ runs, run, blocks, stepIndex, nameOf, onPickRun, onPickStep, children }) {
  if (!run) return <p className="flow-runs__muted">No runs yet. Run it now, or turn it on and it runs on its own.</p>

  const steps = run.steps ?? []
  const step = steps[Math.min(stepIndex, steps.length - 1)]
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
        {steps.length === 0 && <p className="flow-runs__muted">No block has finished yet.</p>}
        {steps.map((ran, index) => {
          const shown = describeStep(ran, blocks)

          return (
            <StepButton
              key={`${ran.blockId}-${index}`}
              title={shown.title}
              told={shown.told}
              took={formatTook(ran.took)}
              isPicked={ran === step}
              onPick={() => onPickStep(index)}
            />
          )
        })}
        {notReached && <p className="flow-runs__muted">{notReached}</p>}
      </section>
      {step && <StepDetail step={step} blocks={blocks} nameOf={nameOf} />}
    </div>
  )
}

function StepButton({ title, told, took, isPicked, onPick }) {
  return (
    <button type="button" className="flow-runs__step" aria-pressed={isPicked} onClick={onPick}>
      <b>{title}</b>
      {told && <span className="flow-runs__one flow-runs__told">{told}</span>}
      {took && <span className="flow-runs__told">Took {took}</span>}
    </button>
  )
}

function StepDetail({ step, blocks, nameOf }) {
  const block = blocks.find(other => other.id === step.blockId)
  const sources = block?.type === 'agent' ? (block.values?.sources ?? []) : []

  return (
    <aside className="flow-runs__values" aria-label="What the block got and gave">
      <h2 className="flow-runs__title">{describeStep(step, blocks).title}</h2>
      {step.got && <p className="flow-runs__label">Got</p>}
      {step.got && <pre className="flow-values">{step.got}</pre>}
      {sources.length > 0 && <p className="flow-runs__label">Looked at</p>}
      {sources.length > 0 && <p>{sources.map(nameOf).join(', ')}</p>}
      <p className="flow-runs__label">{step.error ? 'Error' : 'Gave'}</p>
      <pre className="flow-values">{step.error ?? formatValues(step.values)}</pre>
    </aside>
  )
}
