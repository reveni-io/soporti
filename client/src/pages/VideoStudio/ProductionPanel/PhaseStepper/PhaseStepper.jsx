import './PhaseStepper.css'

const VOICE_STEP = { phase: 'voice', label: 'Voice and music' }
const STEPS = [
  { phase: 'preparing', label: 'Preparing' },
  { phase: 'composing', label: 'Composing' },
  { phase: 'ready', label: 'Ready' },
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
