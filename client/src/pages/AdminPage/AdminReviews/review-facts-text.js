import { REVIEW_STATUS_RUNNING } from '../../../constants.js'
import { describeStart, isQuestion, isUnfinished, pullRequestName, shortSha } from './review-text.js'
import { formatElapsed, formatWhen } from './review-time.js'

const COUNT_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const LIST_FORMAT = new Intl.ListFormat('en', { type: 'conjunction' })
const WAITING_AGAIN = 'Waiting again after an update'

const KIND_NAMES = {
  review_requested: 'Review request',
  labeled: 'Label',
  synchronize: 'New commits',
  mention_command: 'Comment',
  soporti: 'Soporti',
}

function describeWait(review, now) {
  if (review.restarts) return null
  if (review.startedAt) return { label: 'Waited', value: formatElapsed(review.requestedAt, review.startedAt) }
  if (isUnfinished(review)) return { label: 'Waiting for', value: formatElapsed(review.requestedAt, now) }

  return null
}

function describeRunTime(review, now) {
  if (!review.startedAt) return null
  if (isUnfinished(review)) return { label: 'Running for', value: formatElapsed(review.startedAt, now) }

  return { label: 'Took', value: formatElapsed(review.startedAt, review.finishedAt) }
}

export function describeFacts(review, now) {
  const facts = [
    review.requestedBy && { label: 'Asked by', value: review.requestedBy },
    review.kind && { label: 'How', value: KIND_NAMES[review.kind] ?? review.kind },
    { label: 'Asked at', value: formatWhen(review.requestedAt, now) },
    review.movedUpBy && { label: 'Moved up by', value: review.movedUpBy },
    describeWait(review, now),
    describeRunTime(review, now),
    review.cancelledBy && { label: 'Cancelled by', value: review.cancelledBy },
    review.commit && { label: 'Commit', value: shortSha(review.commit), isMono: true },
    review.model && { label: 'Model', value: review.model, isMono: true },
  ]

  return facts.filter(Boolean)
}

function describeConcurrency(concurrency) {
  const count = COUNT_WORDS[concurrency - 1] ?? String(concurrency)

  return concurrency === 1
    ? 'Soporti reviews one pull request at a time.'
    : `Soporti reviews ${count} pull requests at a time.`
}

function describeBusyLead(busy, isRunning) {
  if (isRunning) return busy.length === 1 ? 'The other one is' : 'The others are'

  return busy.some(isQuestion) ? 'Now it is working on' : 'Now it is reviewing'
}

function describeQueuedWait(job, now) {
  const start = describeStart(job, now)

  if (start) return start
  if (job.restarts) return WAITING_AGAIN

  return formatElapsed(job.requestedAt, now)
}

export function describeOthers(review, { activity, now }) {
  const waiting = activity.waiting.filter(job => job.reviewId !== review.id)
  const busy = activity.running.filter(job => job.reviewId !== review.id)

  return {
    title: `${waiting.length} more waiting`,
    concurrency: describeConcurrency(activity.concurrency),
    busyLead: busy.length ? describeBusyLead(busy, review.status === REVIEW_STATUS_RUNNING) : null,
    busy,
    waiting: waiting.map(job => ({ ...job, wait: describeQueuedWait(job, now) })),
  }
}

export function listBusy(jobs) {
  const parts = LIST_FORMAT.formatToParts(jobs.map(pullRequestName))
  const names = parts.filter(part => part.type === 'element')

  return parts.map(part => {
    if (part.type !== 'element') return part

    return { ...part, isQuestion: isQuestion(jobs[names.indexOf(part)]) }
  })
}
