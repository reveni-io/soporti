import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { REVIEW_STATUS_DONE } from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import ReviewFacts from '../ReviewFacts/ReviewFacts.jsx'
import ReviewOthers from '../ReviewOthers/ReviewOthers.jsx'
import ReviewPasses from '../ReviewPasses/ReviewPasses.jsx'
import ReviewSteps from '../ReviewSteps/ReviewSteps.jsx'
import { useReviewPage } from '../hooks/useReviewPage/useReviewPage.js'
import { useServerClock } from '../hooks/useServerClock/useServerClock.js'
import { describeOutcome, describeSize } from '../review-page-text.js'
import { pullRequestName, pullRequestUrl } from '../review-text.js'
import './ReviewPage.css'

const NOT_FOUND_LABEL = 'Review not found'

function labelOf(data) {
  if (!data) return null

  return data.review ? pullRequestName(data.review) : NOT_FOUND_LABEL
}

export default function ReviewPage({ token, onLogout, onLabel }) {
  const { reviewId } = useParams()
  const { data, loading, error, isLive } = useReviewPage({ token, reviewId, onLogout })
  const { now } = useServerClock(data?.clockOffsetMs ?? 0, { isLive })
  const label = labelOf(data)

  useEffect(() => {
    onLabel(label)
  }, [label, onLabel])

  useEffect(() => () => onLabel(null), [onLabel])

  if (loading) return <p className="admin__muted">Loading...</p>
  if (!data) return <p className="alert alert--error">{error}</p>
  if (!data.review) return <ReviewMissing />

  const { review, activity } = data
  const size = describeSize(review)
  const outcome = describeOutcome(review, { now, waiting: activity.waiting })

  return (
    <div className="review-page">
      <header className="review-page__header">
        <div className="review-page__heading">
          <h1 className="review-page__title">{review.title}</h1>
          <p className="review-page__meta">
            <span className="review-page__mono">{pullRequestName(review)}</span>
            {size && <span>{size}</span>}
          </p>
        </div>
        <a
          className="btn btn--secondary review-page__action"
          href={pullRequestUrl(review)}
          target="_blank"
          rel="noreferrer"
        >
          Open on GitHub
        </a>
      </header>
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

function ReviewMissing() {
  return (
    <section className="card review-page__missing">
      <h1 className="review-page__missing-title">There is no such review</h1>
      <p className="review-page__meta">The link may be wrong. Every review Soporti made is in the list.</p>
      <Link className="btn btn--secondary review-page__action" to={ROUTES.ADMIN_REVIEWS}>
        Back to PR reviews
      </Link>
    </section>
  )
}
