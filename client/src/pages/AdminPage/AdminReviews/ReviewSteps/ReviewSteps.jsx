import Icon from '../../../../common/Icon/Icon.jsx'
import { REVIEW_STEP_STATE_NEXT, REVIEW_STEP_STATE_WAS } from '../../../../constants.js'
import { stepStates } from '../review-page-text.js'
import './ReviewSteps.css'

const CHECK_SIZE = 12

export default function ReviewSteps({ review }) {
  return (
    <ol className="review-steps" aria-label="Steps">
      {stepStates(review).map((step, index) => (
        <li
          key={step.id}
          className={`review-steps__step review-steps__step--${step.state}`}
          aria-current={
            step.state === REVIEW_STEP_STATE_WAS || step.state === REVIEW_STEP_STATE_NEXT ? undefined : 'step'
          }
        >
          <span className="review-steps__mark" aria-hidden="true">
            {step.state === REVIEW_STEP_STATE_WAS ? <Icon name="check" size={CHECK_SIZE} /> : index + 1}
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  )
}
