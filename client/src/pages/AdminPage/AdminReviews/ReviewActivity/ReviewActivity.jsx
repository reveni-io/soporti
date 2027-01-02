import { useEffect, useRef, useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { REVIEW_MARK_LIVE, REVIEW_STEP_POSTING, REVIEW_STEPS } from '../../../../constants.js'
import PullRequestLink from '../PullRequestLink/PullRequestLink.jsx'
import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import {
  countFiles,
  describePhases,
  describePlaces,
  describeProgress,
  describeQueueTime,
  describeRestart,
  isQuestion,
  pullRequestName,
  stepFillPercent,
  stepIndex,
} from '../review-text.js'
import { describeAgo, formatElapsed } from '../review-time.js'
import './ReviewActivity.css'

const PHASE_SIZES = [1, 1, 3, 1, 1]
const WAITING_LIST_ID = 'review-activity-waiting'
const CHEVRON_SIZE = 16
const ARROW_SIZE = 16
const ANSWERING_QUESTION = 'Answering a question'

function waitingClassOf(count, isOpen) {
  if (count === 0) return 'review-activity__waiting'
  if (isOpen) return 'review-activity__waiting review-activity__waiting--foldable'

  return 'review-activity__waiting review-activity__waiting--foldable review-activity__waiting--folded'
}

export default function ReviewActivity({ activity, now, notice, isSending, onCancel, onMoveUp }) {
  const [isWaitingOpen, setIsWaitingOpen] = useState(false)
  const { waiting } = activity

  function handleToggleWaiting() {
    setIsWaitingOpen(open => !open)
  }

  return (
    <section className="card review-activity" aria-label="Right now">
      <div className="review-activity__running">
        <RunningList activity={activity} now={now} isSending={isSending} onCancel={onCancel} />
        <ActionNotice notice={notice} />
        {waiting.length > 0 && (
          <button
            type="button"
            className="review-activity__toggle"
            aria-expanded={isWaitingOpen}
            aria-controls={WAITING_LIST_ID}
            onClick={handleToggleWaiting}
          >
            {waiting.length} waiting
            <Icon name="chevron-down" size={CHEVRON_SIZE} className="review-activity__chevron" />
          </button>
        )}
      </div>
      <div id={WAITING_LIST_ID} className={waitingClassOf(waiting.length, isWaitingOpen)}>
        <h2 className="review-activity__heading">Waiting</h2>
        <WaitingList waiting={waiting} now={now} isSending={isSending} onMoveUp={onMoveUp} />
      </div>
    </section>
  )
}

function ActionNotice({ notice }) {
  const noticeRef = useRef(null)
  const className = notice?.isError
    ? 'review-activity__notice review-activity__notice--error'
    : 'review-activity__notice'

  useEffect(() => {
    if (notice) noticeRef.current?.focus()
  }, [notice])

  return (
    <p ref={noticeRef} className={className} role="status" tabIndex={-1}>
      {notice?.text}
    </p>
  )
}

function RunningList({ activity, now, isSending, onCancel }) {
  const { running, concurrency, lastFinishedAt } = activity

  if (running.length === 0) {
    return (
      <p className="review-activity__idle">
        <strong>Nothing to review.</strong>
        {lastFinishedAt && (
          <span className="review-activity__muted"> The last one finished {describeAgo(lastFinishedAt, now)}.</span>
        )}
      </p>
    )
  }

  const isAnsweringOnly = running.every(isQuestion)

  return (
    <>
      <h2 className="review-activity__heading review-activity__heading--live">
        <ReviewMark look={REVIEW_MARK_LIVE} />
        {isAnsweringOnly ? ANSWERING_QUESTION : 'Reviewing now'}
      </h2>
      <ul className="review-activity__runs">
        {running.map(run => (
          <RunItem
            key={run.jobId}
            run={run}
            concurrency={concurrency}
            now={now}
            isAmongReviews={!isAnsweringOnly}
            isSending={isSending}
            onCancel={onCancel}
          />
        ))}
      </ul>
    </>
  )
}

function RunItem({ run, concurrency, now, isAmongReviews, isSending, onCancel }) {
  const canCancel = !isQuestion(run) && Boolean(run.reviewId)

  return (
    <li className="review-run">
      <div className="review-run__head">
        <div className="review-run__about">
          <PullRequestLink className="review-run__title" pullRequest={run} reviewId={run.reviewId}>
            {run.title}
          </PullRequestLink>
          <p className="review-run__meta">
            <span className="review-activity__mono">{pullRequestName(run)}</span>
            {isQuestion(run) && isAmongReviews && <span>{ANSWERING_QUESTION}</span>}
            {run.changedFiles != null && <span>{countFiles(run.changedFiles)}</span>}
            {run.requestedBy && <span>asked by {run.requestedBy}</span>}
          </p>
        </div>
        {canCancel && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            aria-label={`Cancel the review of ${pullRequestName(run)}`}
            disabled={isSending || run.step === REVIEW_STEP_POSTING}
            onClick={() => onCancel(run)}
          >
            Cancel
          </button>
        )}
      </div>
      {run.restarts > 0 && <p className="review-activity__muted">{describeRestart(run.startedAt)}</p>}
      {!isQuestion(run) && <PhaseBar run={run} />}
      <p className="review-run__status">
        <span>{isQuestion(run) ? describePlaces(concurrency) : describeProgress(run)}</span>
        <span className="review-activity__muted">{formatElapsed(run.startedAt, now)}</span>
      </p>
    </li>
  )
}

function PhaseBar({ run }) {
  const current = stepIndex(run.step)

  return (
    <div className="review-phases" role="img" aria-label={describePhases(run)}>
      {REVIEW_STEPS.map((step, index) => (
        <span key={step.id} className={phaseClass(index, current)} style={{ flexGrow: PHASE_SIZES[index] }}>
          {index === current && <i style={{ width: `${stepFillPercent(run)}%` }} />}
        </span>
      ))}
    </div>
  )
}

function phaseClass(index, current) {
  if (index < current) return 'review-phases__step review-phases__step--done'
  if (index === current) return 'review-phases__step review-phases__step--current'

  return 'review-phases__step'
}

function canMoveUp(job) {
  return job.position > 1 && !isQuestion(job) && Boolean(job.reviewId)
}

function WaitingList({ waiting, now, isSending, onMoveUp }) {
  if (waiting.length === 0) return <p className="review-activity__muted">Nobody is waiting.</p>

  return (
    <ol className="review-queue" aria-label="Waiting">
      {waiting.map(job => (
        <li key={job.jobId} className="review-queue__row">
          <span className="review-queue__place" aria-hidden="true">
            {job.position}
          </span>
          <span className="review-queue__main">
            <span className="review-queue__title">{job.title}</span>
            <span className="review-queue__meta">
              <span className="review-activity__mono">{pullRequestName(job)}</span>
              {isQuestion(job) && <span>Question</span>}
              <span>{describeQueueTime(job, now)}</span>
              {job.movedUpBy && <span>moved up by {job.movedUpBy}</span>}
            </span>
          </span>
          {canMoveUp(job) && (
            <button
              type="button"
              className="icon-btn"
              aria-label={`Review ${pullRequestName(job)} next`}
              title="Review next"
              disabled={isSending}
              onClick={() => onMoveUp(job)}
            >
              <Icon name="arrow-up" size={ARROW_SIZE} />
            </button>
          )}
        </li>
      ))}
    </ol>
  )
}
