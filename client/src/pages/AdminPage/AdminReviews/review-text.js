import { generatePath } from 'react-router-dom'
import {
  MS_PER_SECOND,
  PERCENT,
  REVIEWED_PR_STATE_CLOSED,
  REVIEWED_PR_STATE_MERGED,
  REVIEWED_PR_STATE_OPEN,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
  REVIEW_MARK_APPROVED,
  REVIEW_MARK_CANCELLED,
  REVIEW_MARK_FAILED,
  REVIEW_MARK_LIVE,
  REVIEW_MARK_QUEUED,
  REVIEW_MARK_REVIEWED,
  REVIEW_STEP_CHECKING,
  REVIEW_STEP_FINDING,
  REVIEW_STEPS,
} from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import { capitalize, describeAgo, formatClock, formatDuration } from './review-time.js'

const REVIEW_KIND_MENTION = 'mention'

const GITHUB_URL = 'https://github.com'
const SHORT_SHA_LENGTH = 7
const STARTING = 'Starting'
const STEP_ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Last']
const PLACE_WORDS = ['Next', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth']

const FAILURE_REASONS = {
  model_unavailable: 'The model did not answer',
  github_unavailable: 'GitHub did not answer',
  turn_limit: 'It ran out of turns',
  restarts: 'Soporti restarted too many times in the middle',
}
const UNKNOWN_FAILURE = 'Something went wrong'

const CANCEL_REASONS = {
  superseded: 'A newer request took its place',
  pr_closed: 'The pull request was closed before its turn',
}
const CANCELLED_BY_ADMIN = 'by_admin'
const CLOSED_STATES = [REVIEWED_PR_STATE_MERGED, REVIEWED_PR_STATE_CLOSED]

function describePassesDone(done, total) {
  return `Looking for problems, ${done} of ${total} passes done`
}

function describeChecksDone(done, total) {
  return `Checking the findings, ${done} of ${total} done`
}

function describePassesShort(done, total) {
  return `${done} of ${total} passes`
}

function describeChecksShort(done, total) {
  return `${done} of ${total} findings checked`
}

const LONG_PROGRESS = { [REVIEW_STEP_FINDING]: describePassesDone, [REVIEW_STEP_CHECKING]: describeChecksDone }
const SHORT_PROGRESS = { [REVIEW_STEP_FINDING]: describePassesShort, [REVIEW_STEP_CHECKING]: describeChecksShort }

export function isUnfinished(review) {
  return review.status === REVIEW_STATUS_QUEUED || review.status === REVIEW_STATUS_RUNNING
}

export function describeFailure(reason) {
  return FAILURE_REASONS[reason] ?? UNKNOWN_FAILURE
}

export function describeCancel({ reason, cancelledBy }) {
  if (reason === CANCELLED_BY_ADMIN) return cancelledBy ? `Stopped by ${cancelledBy}` : 'Stopped from Soporti'

  return CANCEL_REASONS[reason] ?? null
}

export function isPullRequestClosed(pr) {
  return CLOSED_STATES.includes(pr.state)
}

export function describeRestart(startedAt) {
  return `Started again at ${formatClock(startedAt)}, after an update of Soporti. Nothing was lost.`
}

export function pullRequestUrl({ repoFullName, prNumber }) {
  return `${GITHUB_URL}/${repoFullName}/pull/${prNumber}`
}

export function pullRequestPath({ repoFullName, prNumber }) {
  const [owner, repo] = repoFullName.split('/')

  return generatePath(ROUTES.ADMIN_PULL_REQUEST, { owner, repo, prNumber: String(prNumber) })
}

export function threadUrl(pr, commentId) {
  return `${pullRequestUrl(pr)}#discussion_r${commentId}`
}

export function shortSha(sha) {
  return sha.slice(0, SHORT_SHA_LENGTH)
}

export function pullRequestName({ repoFullName, prNumber }) {
  return `${repoFullName}#${prNumber}`
}

export function isQuestion(job) {
  return job.kind === REVIEW_KIND_MENTION
}

export function countFiles(count) {
  return count === 1 ? '1 file' : `${count} files`
}

export function stepIndex(step) {
  return REVIEW_STEPS.findIndex(entry => entry.id === step)
}

function describeStep(step) {
  return REVIEW_STEPS[stepIndex(step)]?.label ?? STARTING
}

function countsOf(run) {
  if (run.step === REVIEW_STEP_FINDING) return { done: run.passesDone, total: run.passesTotal }
  if (run.step === REVIEW_STEP_CHECKING) return { done: run.checksDone, total: run.checksTotal }

  return null
}

export function describeProgress(run, { isShort = false } = {}) {
  const counts = countsOf(run)

  if (!counts?.total) return describeStep(run.step)

  const texts = isShort ? SHORT_PROGRESS : LONG_PROGRESS

  return texts[run.step](counts.done, counts.total)
}

export function stepFillPercent(run) {
  const counts = countsOf(run)

  if (!counts?.total) return 0

  return Math.round((counts.done / counts.total) * PERCENT)
}

export function describePhases(run) {
  const ordinal = STEP_ORDINALS[Math.max(0, stepIndex(run.step))]

  return `${ordinal} of five steps. ${describeProgress(run)}`
}

export function describePlace(position) {
  const word = PLACE_WORDS[position - 1]

  return word ? `${word} in line` : `Number ${position} in line`
}

export function describeStart(job, now) {
  const waitMs = new Date(job.startsAt) - now

  return waitMs >= MS_PER_SECOND ? `starts in ${formatDuration(waitMs)}` : null
}

function describeWait(job, now) {
  const start = describeStart(job, now)

  return start ? capitalize(start) : describePlace(job.position)
}

function describeAsked(job, now) {
  const ago = describeAgo(job.requestedAt, now)

  if (!job.requestedBy) return `asked ${ago}`

  return `asked by ${job.requestedBy} ${ago}`
}

export function describeQueueTime(job, now) {
  return describeStart(job, now) ?? describeAsked(job, now)
}

export function describePlaces(concurrency) {
  if (concurrency === 1) return 'It takes the only place while it runs.'

  return `It takes one of the ${concurrency} places while it runs.`
}

export function describeOpened(pr, now) {
  if (pr.mergedAt) return `merged ${describeAgo(pr.mergedAt, now)}`
  if (pr.state !== REVIEWED_PR_STATE_OPEN && pr.closedAt) return `closed ${describeAgo(pr.closedAt, now)}`
  if (pr.openedAt) return `opened ${describeAgo(pr.openedAt, now)}`

  return null
}

function describeCommitsSince(pr) {
  if (!pr.hasCommitsSinceReview) return null
  if (pr.commitsSinceReview === null) return 'force-pushed since'

  return pr.commitsSinceReview === 1 ? '1 commit since' : `${pr.commitsSinceReview} commits since`
}

function describeRunning(pr, { running }) {
  const run = running.find(job => job.reviewId === pr.review.id)

  return { look: REVIEW_MARK_LIVE, label: 'Reviewing', detail: run ? describeProgress(run, { isShort: true }) : null }
}

function describeQueued(pr, { waiting, now }) {
  const job = waiting.find(entry => entry.reviewId === pr.review.id)

  return { look: REVIEW_MARK_QUEUED, label: 'Queued', detail: job ? describeWait(job, now) : null }
}

function describeDone(pr, { now }) {
  const reviews = pr.reviewsDone > 1 ? `${pr.reviewsDone} reviews` : null
  const parts = [describeAgo(pr.review.finishedAt, now), reviews, describeCommitsSince(pr)].filter(Boolean)
  const { approved } = pr.review

  return {
    look: approved ? REVIEW_MARK_APPROVED : REVIEW_MARK_REVIEWED,
    label: approved ? 'Approved' : 'Reviewed',
    detail: capitalize(parts.join(', ')),
  }
}

function describeFailed(pr, { now }) {
  return {
    look: REVIEW_MARK_FAILED,
    label: 'Failed',
    detail: capitalize(describeAgo(pr.review.finishedAt, now)),
    note: describeFailure(pr.review.reason),
    isWarning: true,
  }
}

function describeCancelled(pr, { now }) {
  const { finishedAt, requestedAt } = pr.review

  return {
    look: REVIEW_MARK_CANCELLED,
    label: 'Cancelled',
    detail: capitalize(describeAgo(finishedAt ?? requestedAt, now)),
    note: describeCancel(pr.review),
  }
}

const ROW_STATES = {
  [REVIEW_STATUS_RUNNING]: describeRunning,
  [REVIEW_STATUS_QUEUED]: describeQueued,
  [REVIEW_STATUS_DONE]: describeDone,
  [REVIEW_STATUS_FAILED]: describeFailed,
}

export function describeRowState(pr, context) {
  const describe = ROW_STATES[pr.review.status] ?? describeCancelled

  return describe(pr, context)
}
