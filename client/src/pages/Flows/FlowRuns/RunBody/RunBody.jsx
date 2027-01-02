import RunDiagram from '../RunDiagram/RunDiagram.jsx'
import { formatWhen } from '../../block-catalog.js'
import {
  describeNotReached,
  describeStep,
  describeTime,
  describeWrapUp,
  findAgentOfStep,
  formatValues,
  markRun,
  runStatus,
  runTitle,
} from '../../run-summary.js'
import './RunBody.css'

const STEP_DETAIL_LABEL = 'What the block got and gave'
const ERROR_LABEL = 'Error'
const GAVE_LABEL = 'Gave'

export default function RunBody({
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
  if (!run) return <p className="run-body__wait">No runs yet. Run it now, or turn it on and it runs on its own.</p>

  const { blocks } = graph
  const steps = run.steps ?? []
  const status = runStatus(run)
  const notReached = describeNotReached(run, blocks)

  return (
    <div className="run-body">
      <nav className="run-body__list" aria-label="Runs">
        {runs.map(other => {
          return (
            <button
              key={other.id}
              type="button"
              className="run-body__run"
              aria-pressed={other.id === run.id}
              onClick={() => onPickRun(other.id)}
            >
              <b className="run-body__one">{runTitle(other)}</b>
              <span className={`run-body__one run-body__state run-body__state--${runStatus(other).tone}`}>
                {runStatus(other).label}
              </span>
              <span className="run-body__when">{formatWhen(other.startedAt)}</span>
            </button>
          )
        })}
      </nav>
      <section className="run-body__steps" aria-label="Steps">
        <h2 className="run-body__title">{runTitle(run)}</h2>
        <p className={`run-body__state run-body__state--${status.tone}`}>{status.label}</p>
        {children}
        <RunDiagram key={`diagram-${run.id}`} graph={graph} marks={markRun(run)} onPickBlock={onPickBlock} />
        {steps.length === 0 && <p className="run-body__muted">No block has finished yet.</p>}
        {steps.map((ran, index) => {
          const shown = describeStep(ran, blocks)

          return (
            <StepButton
              key={`${ran.blockId}-${index}`}
              title={shown.title}
              told={shown.told}
              time={describeTime(ran)}
              note={describeWrapUp(ran)}
              isPicked={ran === step}
              onPick={() => onPickStep(index)}
            />
          )
        })}
        {notReached && <p className="run-body__muted">{notReached}</p>}
      </section>
      <StepDetail step={step} blocks={blocks} describeSources={describeSources} />
    </div>
  )
}

function StepButton({ title, told, time, note, isPicked, onPick }) {
  return (
    <button type="button" className="run-body__step" aria-pressed={isPicked} onClick={onPick}>
      <b>{title}</b>
      {told && <span className="run-body__one run-body__told">{told}</span>}
      {time && <span className="run-body__told">{time}</span>}
      {note && <span className="run-body__told">{note}</span>}
    </button>
  )
}

function StepDetail({ step, blocks, describeSources }) {
  if (!step) return <aside className="run-body__values run-body__values--empty" aria-label={STEP_DETAIL_LABEL} />

  const agent = findAgentOfStep(step, blocks)
  const outcomeLabel = step.error ? ERROR_LABEL : GAVE_LABEL
  const outcome = step.error ?? formatValues(step.values)

  return (
    <aside className="run-body__values" aria-label={STEP_DETAIL_LABEL}>
      <h2 className="run-body__title">{describeStep(step, blocks).title}</h2>
      {step.got && <p className="run-body__label">Got</p>}
      {step.got && <pre className="flows__values">{step.got}</pre>}
      {agent && <p className="run-body__label">Looked at</p>}
      {agent && <p>{describeSources(agent.values?.sources ?? [])}</p>}
      <p className="run-body__label">{outcomeLabel}</p>
      <pre className="flows__values">{outcome}</pre>
    </aside>
  )
}
