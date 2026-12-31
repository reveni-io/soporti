import Icon from '../Icon/Icon.jsx'
import { VIDEO_STEPS } from '../../constants.js'
import './VideoSteps.css'

const STEPS = [
  { id: VIDEO_STEPS.BRIEF, label: 'Brief' },
  { id: VIDEO_STEPS.STORYBOARD, label: 'Storyboard' },
  { id: VIDEO_STEPS.VIDEO, label: 'Video' },
]
const CHECK_ICON_SIZE = 12
const STEP_STATES = { DONE: 'done', CURRENT: 'current', NEXT: 'next' }

function stepState(index, currentIndex, isReachable) {
  if (index === currentIndex) return STEP_STATES.CURRENT
  if (index < currentIndex || isReachable) return STEP_STATES.DONE

  return STEP_STATES.NEXT
}

export default function VideoSteps({ current, reachable = [], onSelect }) {
  const currentIndex = STEPS.findIndex(step => step.id === current)

  return (
    <nav className="video-steps" aria-label="Steps">
      <ol className="video-steps__list">
        {STEPS.map((step, index) => {
          const isReachable = index !== currentIndex && reachable.includes(step.id)

          return (
            <Step
              key={step.id}
              label={step.label}
              number={index + 1}
              state={stepState(index, currentIndex, isReachable)}
              onSelect={isReachable ? () => onSelect(step.id) : null}
            />
          )
        })}
      </ol>
    </nav>
  )
}

function Step({ label, number, state, onSelect }) {
  const className = `video-steps__step video-steps__step--${state}`

  if (onSelect) {
    return (
      <li className={`${className} video-steps__step--link`}>
        <button type="button" className="video-steps__link" onClick={onSelect}>
          <StepContent label={label} number={number} state={state} />
        </button>
      </li>
    )
  }

  return (
    <li className={className} aria-current={state === STEP_STATES.CURRENT ? 'step' : undefined}>
      <StepContent label={label} number={number} state={state} />
    </li>
  )
}

function StepContent({ label, number, state }) {
  return (
    <>
      <span className="video-steps__mark" aria-hidden="true">
        {state === STEP_STATES.DONE ? <Icon name="check" size={CHECK_ICON_SIZE} /> : number}
      </span>
      {label}
    </>
  )
}
