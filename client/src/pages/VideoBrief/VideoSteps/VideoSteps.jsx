import Icon from '../../../common/Icon/Icon.jsx'
import { VIDEO_STEPS } from '../../../constants.js'
import './VideoSteps.css'

const STEPS = [
  { id: VIDEO_STEPS.BRIEF, label: 'Brief' },
  { id: VIDEO_STEPS.STORYBOARD, label: 'Storyboard' },
  { id: VIDEO_STEPS.VIDEO, label: 'Video' },
]
const CHECK_ICON_SIZE = 12

function stepState(index, currentIndex) {
  if (index < currentIndex) return 'done'
  if (index === currentIndex) return 'current'

  return 'next'
}

export default function VideoSteps({ current }) {
  const currentIndex = STEPS.findIndex(step => step.id === current)

  return (
    <nav className="video-steps" aria-label="Steps">
      <ol className="video-steps__list">
        {STEPS.map((step, index) => (
          <Step key={step.id} label={step.label} number={index + 1} state={stepState(index, currentIndex)} />
        ))}
      </ol>
    </nav>
  )
}

function Step({ label, number, state }) {
  return (
    <li
      className={`video-steps__step video-steps__step--${state}`}
      aria-current={state === 'current' ? 'step' : undefined}
    >
      <span className="video-steps__mark" aria-hidden="true">
        {state === 'done' ? <Icon name="check" size={CHECK_ICON_SIZE} /> : number}
      </span>
      {label}
    </li>
  )
}
