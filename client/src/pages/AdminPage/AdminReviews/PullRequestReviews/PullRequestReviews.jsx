import { useId } from 'react'
import PullRequestLink from '../PullRequestLink/PullRequestLink.jsx'
import { describeCommitsSinceReview, describeRound } from '../pull-request-text.js'
import './PullRequestReviews.css'

export default function PullRequestReviews({ pullRequest, reviews, now }) {
  const titleId = useId()
  const pending = describeCommitsSinceReview(pullRequest)

  if (reviews.length === 0) return null

  return (
    <section className="card pull-request-reviews" aria-labelledby={titleId}>
      <h2 id={titleId} className="pull-request-reviews__title">
        Reviews
      </h2>
      <ol className="pull-request-reviews__list">
        {pending && (
          <li className="pull-request-reviews__round pull-request-reviews__round--pending">
            <p className="pull-request-reviews__name">{pending}</p>
          </li>
        )}
        {reviews.map((review, index) => (
          <Round
            key={review.id}
            reviewId={review.id}
            pullRequest={pullRequest}
            round={describeRound(review, { number: reviews.length - index, now })}
          />
        ))}
      </ol>
    </section>
  )
}

function Round({ round, reviewId, pullRequest }) {
  const { title, when, result, asked, isRecovered } = round

  return (
    <li className="pull-request-reviews__round">
      <p className="pull-request-reviews__name">
        <PullRequestLink className="pull-request-reviews__link" pullRequest={pullRequest} reviewId={reviewId}>
          {title}
        </PullRequestLink>
      </p>
      {when && (
        <p className="pull-request-reviews__muted">
          {when.text}
          {when.sha && (
            <>
              {' '}
              <span className="pull-request-reviews__mono">{when.sha}</span>
            </>
          )}
        </p>
      )}
      {result && <p className="pull-request-reviews__result">{result}</p>}
      {asked && <p className="pull-request-reviews__muted">{asked}</p>}
      {isRecovered && <p className="pull-request-reviews__muted">Recovered from GitHub.</p>}
    </li>
  )
}
