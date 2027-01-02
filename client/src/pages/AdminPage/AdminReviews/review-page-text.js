import {
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
  REVIEW_STEP_STATE_NEXT,
  REVIEW_STEP_STATE_WAS,
  REVIEW_STEPS,
} from '../../../constants.js'
import {
  describeCancel,
  describeFailure,
  describePlace,
  describeRestart,
  isUnfinished,
  stepIndex,
} from './review-text.js'
import { describeAgo } from './review-time.js'

const NUMBER_FORMAT = new Intl.NumberFormat('en-US')
const NO_STEP_INDEX = -1
const WAITING_AFTER_UPDATE =
  'Soporti was updated in the middle of this review, so it waits to start again. Nothing was lost.'

const STEP_NOW = 'now'
const STEP_STOPPED = 'stopped'

export function describeSize({ changedFiles, additions, deletions }) {
  if (changedFiles == null) return null

  const files = changedFiles === 1 ? '1 file' : `${NUMBER_FORMAT.format(changedFiles)} files`

  if (additions == null || deletions == null) return files

  return `${files}, +${NUMBER_FORMAT.format(additions)} −${NUMBER_FORMAT.format(deletions)}`
}

function describeQueuedOutcome(review, { waiting }) {
  if (review.restarts > 0) return WAITING_AFTER_UPDATE

  const job = waiting.find(entry => entry.reviewId === review.id)

  return job ? `Waiting its turn: ${describePlace(job.position).toLowerCase()}.` : 'Waiting its turn.'
}

function describeRunningOutcome(review) {
  return review.restarts > 0 ? describeRestart(review.startedAt) : null
}

function describeDoneOutcome(review, { now }) {
  const finished = `Finished ${describeAgo(review.finishedAt, now)}.`

  return review.approved ? `${finished} It approved the pull request.` : finished
}

function describeFailedOutcome(review, { now }) {
  return `Failed ${describeAgo(review.finishedAt, now)}. ${describeFailure(review.reason)}.`
}

function describeCancelledOutcome(review, { now }) {
  const reason = describeCancel(review.reason)
  const cancelled = `Cancelled ${describeAgo(review.finishedAt ?? review.requestedAt, now)}.`

  return [cancelled, reason && `${reason}.`, 'Nothing was posted on GitHub.'].filter(Boolean).join(' ')
}

const OUTCOMES = {
  [REVIEW_STATUS_QUEUED]: describeQueuedOutcome,
  [REVIEW_STATUS_RUNNING]: describeRunningOutcome,
  [REVIEW_STATUS_DONE]: describeDoneOutcome,
  [REVIEW_STATUS_FAILED]: describeFailedOutcome,
  [REVIEW_STATUS_CANCELLED]: describeCancelledOutcome,
}

export function describeOutcome(review, context) {
  return OUTCOMES[review.status]?.(review, context) ?? null
}

function currentStepIndex(review) {
  if (review.status === REVIEW_STATUS_DONE) return REVIEW_STEPS.length
  if (review.status === REVIEW_STATUS_QUEUED || !review.startedAt) return NO_STEP_INDEX

  return Math.max(stepIndex(review.step), 0)
}

export function stepStates(review) {
  const current = currentStepIndex(review)
  const currentState = isUnfinished(review) ? STEP_NOW : STEP_STOPPED

  return REVIEW_STEPS.map((step, index) => {
    if (index < current) return { ...step, state: REVIEW_STEP_STATE_WAS }

    return { ...step, state: index === current ? currentState : REVIEW_STEP_STATE_NEXT }
  })
}
