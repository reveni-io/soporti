import { useState } from 'react'
import FlowHeader from '../FlowHeader/FlowHeader.jsx'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import { useFlowRuns } from './hooks/useFlowRuns/useFlowRuns.js'
import RunNow from './RunNow/RunNow.jsx'
import { formatWhen } from '../block-catalog.js'
import { describeStep, formatValues, runStatus, runTitle } from './run-summary.js'
import './FlowRuns.css'

export default function FlowRuns({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)
  const { runs, error: runsError, reload } = useFlowRuns(token, flowId, onLogout)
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
        <RunNow flow={flow} token={token} onLogout={onLogout} onStarted={handleStarted} />
      </FlowHeader>
      {runsError && <p className="alert alert--error flow-runs__notice">{runsError}</p>}
      <RunBody
        runs={runs}
        run={run}
        blocks={flow.graph.blocks}
        stepIndex={pickedStep}
        onPickRun={handlePickRun}
        onPickStep={setPickedStep}
      />
    </div>
  )
}

function RunBody({ runs, run, blocks, stepIndex, onPickRun, onPickStep }) {
  if (!run) return <p className="flow-runs__muted">No runs yet. Run it now, or turn it on and it runs on its own.</p>

  const steps = run.steps ?? []
  const step = steps[Math.min(stepIndex, steps.length - 1)]
  const status = runStatus(run)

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
        {steps.length === 0 && <p className="flow-runs__muted">No block has finished yet.</p>}
        {steps.map((ran, index) => {
          const shown = describeStep(ran, blocks)

          return (
            <StepButton
              key={`${ran.blockId}-${index}`}
              title={shown.title}
              told={shown.told}
              isPicked={ran === step}
              onPick={() => onPickStep(index)}
            />
          )
        })}
      </section>
      {step && (
        <aside className="flow-runs__values" aria-label="What the block gave">
          <h2 className="flow-runs__title">{describeStep(step, blocks).title}</h2>
          <pre className="flow-values">{formatValues(step.values)}</pre>
        </aside>
      )}
    </div>
  )
}

function StepButton({ title, told, isPicked, onPick }) {
  return (
    <button type="button" className="flow-runs__step" aria-pressed={isPicked} onClick={onPick}>
      <b>{title}</b>
      {told && <span className="flow-runs__one flow-runs__told">{told}</span>}
    </button>
  )
}
