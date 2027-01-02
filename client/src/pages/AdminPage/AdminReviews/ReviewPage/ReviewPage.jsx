import { useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { REVIEW_STEP_POSTING } from '../../../../constants.js'
import MissingNotice from '../MissingNotice/MissingNotice.jsx'
import PullRequestHeader from '../PullRequestHeader/PullRequestHeader.jsx'
import ReviewDiscarded from '../ReviewDiscarded/ReviewDiscarded.jsx'
import ReviewFacts from '../ReviewFacts/ReviewFacts.jsx'
import ReviewGaps from '../ReviewGaps/ReviewGaps.jsx'
import ReviewOthers from '../ReviewOthers/ReviewOthers.jsx'
import ReviewPasses from '../ReviewPasses/ReviewPasses.jsx'
import ReviewResult from '../ReviewResult/ReviewResult.jsx'
import ReviewSteps from '../ReviewSteps/ReviewSteps.jsx'
import { useReviewActions } from '../hooks/useReviewActions/useReviewActions.js'
import { useReviewPage } from '../hooks/useReviewPage/useReviewPage.js'
import { useSubpageLabel } from '../hooks/useSubpageLabel/useSubpageLabel.js'
import { describeFacts, describeTimes } from '../review-facts-text.js'
import { canReviewAgain, describeGaps } from '../review-gaps-text.js'
import { describeOutcome, describeOutcomeLine } from '../review-page-text.js'
import { isUnfinished, pullRequestName } from '../review-text.js'
import './ReviewPage.css'

const NOT_FOUND_LABEL = 'Review not found'
const CANCELLED_TEXT = 'Review cancelled. Nothing was posted on GitHub.'

function labelOf(data) {
  if (!data) return null

  return data.review ? pullRequestName(data.review) : NOT_FOUND_LABEL
}

export default function ReviewPage({ token, onLogout, onLabel }) {
  const { reviewId } = useParams()
  const { data, loading, error, isLive, now, reload } = useReviewPage({ token, reviewId, onLogout })
  const actions = useReviewActions({ token, onLogout, reload })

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
  const times = describeTimes(review)
  const gaps = describeGaps(review)

  function handleCancel() {
    actions.cancel({ ...review, reviewId: review.id }, CANCELLED_TEXT)
  }

  function handleReviewAgain() {
    actions.retry(review)
  }

  return (
    <div className="review-page">
      <PullRequestHeader pullRequest={review}>
        {isUnfinished(review) && (
          <button
            type="button"
            className="btn btn--secondary"
            disabled={actions.isSending || review.step === REVIEW_STEP_POSTING}
            onClick={handleCancel}
          >
            Cancel review
          </button>
        )}
        {review.langfuseUrl && (
          <a className="btn btn--secondary" href={review.langfuseUrl} target="_blank" rel="noreferrer">
            Open in Langfuse
          </a>
        )}
      </PullRequestHeader>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {(outcome || actions.notice) && <Outcome text={outcome} notice={actions.notice} review={review} />}
      {gaps && (
        <ReviewGaps
          gaps={gaps}
          canReviewAgain={canReviewAgain(review, activity)}
          isSending={actions.isSending}
          onReviewAgain={handleReviewAgain}
        />
      )}
      {review.result && <ReviewResult review={review} />}
      <div className="review-page__columns">
        <div className="review-page__main">
          {!times && <ReviewSteps review={review} />}
          {review.result?.isKept && <ReviewDiscarded result={review.result} />}
          <ReviewPasses review={review} now={now} />
        </div>
        <div className="review-page__side">
          {times && <ReviewFacts title={times.title} facts={times.facts} />}
          <ReviewFacts title="This review" facts={describeFacts(review, now)} />
          {isLive && <ReviewOthers review={review} activity={activity} now={now} />}
        </div>
      </div>
    </div>
  )
}

function outcomeClassOf(notice) {
  return notice?.isError ? 'note review-page__outcome review-page__outcome--error' : 'note review-page__outcome'
}

function Outcome({ text, notice, review }) {
  const outcomeRef = useRef(null)
  const line = describeOutcomeLine(review, { outcome: text, notice })

  useEffect(() => {
    if (notice) outcomeRef.current?.focus()
  }, [notice])

  return (
    <p ref={outcomeRef} className={outcomeClassOf(notice)} role="status" tabIndex={-1}>
      {line.text}
      {line.hasLink && (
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
