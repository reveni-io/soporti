import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { REVIEW_MARK_LIVE, REVIEW_STEPS } from '../../../../constants.js'
import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import {
  countFiles,
  describePhases,
  describePlaces,
  describeProgress,
  describeQueueTime,
  isQuestion,
  pullRequestName,
  pullRequestUrl,
  stepFillPercent,
  stepIndex,
} from '../review-text.js'
import { describeAgo, formatClock, formatElapsed } from '../review-time.js'
import './ReviewActivity.css'

const PHASE_SIZES = [1, 1, 3, 1, 1]
const WAITING_LIST_ID = 'review-activity-waiting'
const CHEVRON_SIZE = 16
const ANSWERING_QUESTION = 'Answering a question'

function waitingClassOf(count, isOpen) {
  if (count === 0) return 'review-activity__waiting'
  if (isOpen) return 'review-activity__waiting review-activity__waiting--foldable'

  return 'review-activity__waiting review-activity__waiting--foldable review-activity__waiting--folded'
}

export default function ReviewActivity({ activity, now }) {
  const [isWaitingOpen, setIsWaitingOpen] = useState(false)
  const { waiting } = activity

  function handleToggleWaiting() {
    setIsWaitingOpen(open => !open)
  }

  return (
    <section className="card review-activity" aria-label="Right now">
      <div className="review-activity__running">
        <RunningList activity={activity} now={now} />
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
        <WaitingList waiting={waiting} now={now} />
      </div>
    </section>
  )
}

function RunningList({ activity, now }) {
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
          <RunItem key={run.jobId} run={run} concurrency={concurrency} now={now} isAmongReviews={!isAnsweringOnly} />
        ))}
      </ul>
    </>
  )
}

function RunItem({ run, concurrency, now, isAmongReviews }) {
  return (
    <li className="review-run">
      <a className="review-run__title" href={pullRequestUrl(run)} target="_blank" rel="noreferrer">
        {run.title}
      </a>
      <p className="review-run__meta">
        <span className="review-activity__mono">{pullRequestName(run)}</span>
        {isQuestion(run) && isAmongReviews && <span>{ANSWERING_QUESTION}</span>}
        {run.changedFiles != null && <span>{countFiles(run.changedFiles)}</span>}
        {run.requestedBy && <span>asked by {run.requestedBy}</span>}
      </p>
      {run.restarts > 0 && (
        <p className="review-activity__muted">
          Started again at {formatClock(run.startedAt)}, after an update of Soporti. Nothing was lost.
        </p>
      )}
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

function WaitingList({ waiting, now }) {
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
            </span>
          </span>
        </li>
      ))}
    </ol>
  )
}
