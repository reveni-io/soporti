import { Link } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { REVIEW_FINDING_PARAM } from '../../../../constants.js'
import { describeAttention, isFailureNotice } from '../attention-text.js'
import { isPullRequestClosed, pullRequestName, pullRequestPath } from '../review-text.js'
import './AttentionNotice.css'

const ICON_SIZE = 16

export default function AttentionNotice({ pr, now, isSending, onRetry, onDismiss }) {
  const name = pullRequestName(pr)
  const { findingId } = pr.attention
  const canRetry = isFailureNotice(pr.attention) && !isPullRequestClosed(pr)

  return (
    <p className="attention-notice">
      <Icon name="alert" size={ICON_SIZE} className="attention-notice__icon" />
      <span>
        {describeAttention(pr, now)}
        {canRetry && (
          <button
            type="button"
            className="text-btn attention-notice__action"
            aria-label={`Try ${name} again`}
            disabled={isSending}
            onClick={() => onRetry(pr)}
          >
            Try again
          </button>
        )}
        {findingId !== null && (
          <Link
            className="text-btn attention-notice__action"
            to={{ pathname: pullRequestPath(pr), search: `?${REVIEW_FINDING_PARAM}=${findingId}` }}
            aria-label={`See the finding of ${name}`}
          >
            See the finding
          </Link>
        )}
        <button
          type="button"
          className="text-btn attention-notice__action"
          aria-label={`Dismiss the notice of ${name}`}
          disabled={isSending}
          onClick={() => onDismiss(pr)}
        >
          Dismiss
        </button>
      </span>
    </p>
  )
}
