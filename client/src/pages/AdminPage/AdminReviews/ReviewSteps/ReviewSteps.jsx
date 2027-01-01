import Icon from '../../../../common/Icon/Icon.jsx'
import { STEP_NEXT, STEP_WAS, stepStates } from '../review-page-text.js'
import './ReviewSteps.css'

const CHECK_SIZE = 12

export default function ReviewSteps({ review }) {
  return (
    <ol className="review-steps" aria-label="Steps">
      {stepStates(review).map((step, index) => (
        <li
          key={step.id}
          className={`review-steps__step review-steps__step--${step.state}`}
          aria-current={step.state === STEP_WAS || step.state === STEP_NEXT ? undefined : 'step'}
        >
          <span className="review-steps__mark" aria-hidden="true">
            {step.state === STEP_WAS ? <Icon name="check" size={CHECK_SIZE} /> : index + 1}
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  )
}
