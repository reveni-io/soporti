import { useParams } from 'react-router-dom'
import { REVIEW_STATUS_DONE } from '../../../../constants.js'
import MissingNotice from '../MissingNotice/MissingNotice.jsx'
import PullRequestHeader from '../PullRequestHeader/PullRequestHeader.jsx'
import ReviewFacts from '../ReviewFacts/ReviewFacts.jsx'
import ReviewOthers from '../ReviewOthers/ReviewOthers.jsx'
import ReviewPasses from '../ReviewPasses/ReviewPasses.jsx'
import ReviewSteps from '../ReviewSteps/ReviewSteps.jsx'
import { useReviewPage } from '../hooks/useReviewPage/useReviewPage.js'
import { useSubpageLabel } from '../hooks/useSubpageLabel/useSubpageLabel.js'
import { describeOutcome } from '../review-page-text.js'
import { pullRequestName } from '../review-text.js'
import './ReviewPage.css'

const NOT_FOUND_LABEL = 'Review not found'

function labelOf(data) {
  if (!data) return null

  return data.review ? pullRequestName(data.review) : NOT_FOUND_LABEL
}

export default function ReviewPage({ token, onLogout, onLabel }) {
  const { reviewId } = useParams()
  const { data, loading, error, isLive, now } = useReviewPage({ token, reviewId, onLogout })

  useSubpageLabel(labelOf(data), onLabel)

  if (loading) return <p className="admin__muted">Loading...</p>
  if (!data) return <p className="alert alert--error">{error}</p>
  if (!data.review) {
    return (
      <MissingNotice
        title="There is no such review"
        text="The link may be wrong. Every review Soporti made is in the list."
      />
    )
  }

  const { review, activity } = data
  const outcome = describeOutcome(review, { now, waiting: activity.waiting })

  return (
    <div className="review-page">
      <PullRequestHeader pullRequest={review} />
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {outcome && <Outcome text={outcome} review={review} />}
      <div className="review-page__columns">
        <div className="review-page__main">
          <ReviewSteps review={review} />
          <ReviewPasses review={review} now={now} />
        </div>
        <div className="review-page__side">
          <ReviewFacts review={review} now={now} />
          {isLive && <ReviewOthers review={review} activity={activity} now={now} />}
        </div>
      </div>
    </div>
  )
}

function Outcome({ text, review }) {
  const hasLink = review.status === REVIEW_STATUS_DONE && Boolean(review.reviewUrl)

  return (
    <p className="note review-page__outcome" role="status">
      {text}
      {hasLink && (
        <>
          {' '}
          <a className="review-page__link" href={review.reviewUrl} target="_blank" rel="noreferrer">
            See the review on GitHub
          </a>
        </>
      )}
    </p>
  )
}
