import { VERSION_PHASES } from '../../version-state.js'
import './PhaseStepper.css'

const VOICE_STEP = { phase: VERSION_PHASES.VOICE, label: 'Voice and music' }
const STEPS = [
  { phase: VERSION_PHASES.PREPARING, label: 'Preparing' },
  { phase: VERSION_PHASES.COMPOSING, label: 'Composing' },
  { phase: VERSION_PHASES.READY, label: 'Ready' },
]
const VOICED_STEPS = [VOICE_STEP, ...STEPS]

function currentStepIndex(steps, phase) {
  return Math.max(
    0,
    steps.findIndex(step => step.phase === phase)
  )
}

function stepState(index, current) {
  if (index < current) return 'done'
  if (index === current) return 'current'

  return 'pending'
}

export default function PhaseStepper({ phase, hasVoice = false }) {
  const steps = hasVoice ? VOICED_STEPS : STEPS
  const current = currentStepIndex(steps, phase)

  return (
    <ol className="phase-stepper" aria-label="Generation steps">
      {steps.map((step, index) => (
        <li
          key={step.phase}
          className={`phase-stepper__step phase-stepper__step--${stepState(index, current)}`}
          aria-current={index === current ? 'step' : undefined}
        >
          {step.label}
        </li>
      ))}
    </ol>
  )
}
