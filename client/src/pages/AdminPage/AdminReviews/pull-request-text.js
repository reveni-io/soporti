import {
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
} from '../../../constants.js'
import { describeCancel, describeFailure, isPullRequestClosed, shortSha } from './review-text.js'
import { capitalize, formatDayAndClock, formatElapsed } from './review-time.js'

const OUTSIDE_DIFF_PLACEMENT = 'outside_diff'
const OUTSIDE_DIFF_TEXT = 'Outside the changed lines'
const MAX_EFFORT = 5
const ORDINAL_WORDS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth']
const SYNCHRONIZE_KIND = 'synchronize'
const ASKED_WAYS = {
  review_requested: 'with a review request',
  mention_command: 'with a mention',
  labeled: 'with a label',
  soporti: 'from Soporti',
}
const CHECK_STATES = { completed: 'Passing', pending: 'Running', failed: 'Failing' }

function plural(count, noun) {
  return count === 1 ? `1 ${noun}` : `${count} ${noun}s`
}

export function describeTextOnlyTitle(count, hasThreaded) {
  const amount = hasThreaded ? `${count} more` : plural(count, 'finding')

  return `${amount}, only in the review text`
}

export function describeTextOnlyWhere(finding) {
  if (finding.placement === OUTSIDE_DIFF_PLACEMENT) return OUTSIDE_DIFF_TEXT

  return finding.category ? capitalize(finding.category) : null
}

export function countRecoveredTextFindings(reviews) {
  return reviews.reduce((total, review) => total + (review.recovered ? (review.textFindings ?? 0) : 0), 0)
}

export function describeRecoveredTextFindings(count) {
  const them = count === 1 ? '1 of them comes' : `${count} of them come`

  return `${them} from reviews recovered from GitHub, which kept only how many there were.`
}

export function describeCommitsSinceReview(pullRequest) {
  if (!pullRequest.hasCommitsSinceReview) return null
  if (pullRequest.commitsSinceReview === null) return 'Force-pushed since the last review'

  return `${plural(pullRequest.commitsSinceReview, 'commit')} since the last review`
}

function describeOrdinal(number) {
  const word = ORDINAL_WORDS[number - 1]

  return word ? `${word} review` : `Review ${number}`
}

function describeWhen(review, now) {
  const at = review.finishedAt ?? review.startedAt ?? review.requestedAt
  const day = at ? capitalize(formatDayAndClock(at, now)) : null

  if (!review.commit) return day ? { text: day, sha: null } : null

  return { text: day ? `${day}, on` : 'On', sha: shortSha(review.commit) }
}

function describeDoneResult(review, isFirst) {
  const found = review.found > 0 ? plural(review.found, isFirst ? 'finding' : 'new finding') : 'No findings'
  const fixes = review.checkedFixes > 0 && `${review.checkedFixes} checked as fixed`
  const approved = review.approved && 'approved'

  return [found, fixes, approved].filter(Boolean).join(', ')
}

function describeCancelledResult(review) {
  const reason = describeCancel(review)

  return reason ? `Cancelled. ${reason}` : 'Cancelled'
}

const RESULTS = {
  [REVIEW_STATUS_QUEUED]: () => 'Waiting its turn',
  [REVIEW_STATUS_RUNNING]: () => 'Reviewing now',
  [REVIEW_STATUS_DONE]: describeDoneResult,
  [REVIEW_STATUS_FAILED]: review => `Failed. ${describeFailure(review.reason)}`,
  [REVIEW_STATUS_CANCELLED]: describeCancelledResult,
}

function describeAsker(review) {
  if (review.kind === SYNCHRONIZE_KIND) return 'Started by new commits.'

  const asker = review.requestedBy && `by ${review.requestedBy}`
  const way = ASKED_WAYS[review.kind]

  if (!asker && !way) return null

  return `${['Asked', asker, way].filter(Boolean).join(' ')}.`
}

function describeTimes(review) {
  const waited = review.startedAt && `waited ${formatElapsed(review.requestedAt, review.startedAt)}`
  const took = review.startedAt && review.finishedAt && `took ${formatElapsed(review.startedAt, review.finishedAt)}`
  const times = [waited, took].filter(Boolean)

  return times.length > 0 ? `${capitalize(times.join(', '))}.` : null
}

export function describeRound(review, { number, now }) {
  const asked = review.recovered ? null : [describeAsker(review), describeTimes(review)].filter(Boolean).join(' ')

  return {
    title: describeOrdinal(number),
    when: describeWhen(review, now),
    result: RESULTS[review.status]?.(review, number === 1) ?? null,
    asked: asked || null,
    isRecovered: review.recovered,
  }
}

export function describeAbout(pullRequest) {
  const { summary, risk, effort, branch, ciState } = pullRequest
  const facts = [
    risk && { label: 'Merge risk', value: capitalize(risk) },
    effort && { label: 'Effort to review', value: `${effort} of ${MAX_EFFORT}` },
    branch && { label: 'Branch', value: branch, isMono: true },
    CHECK_STATES[ciState] && { label: 'Checks', value: CHECK_STATES[ciState] },
  ].filter(Boolean)

  if (!summary && facts.length === 0) return null

  return { summary, facts }
}

function placeInLine(place) {
  const word = ORDINAL_WORDS[place - 1]

  return word ? `${word.toLowerCase()} in line` : `number ${place} in line`
}

function describeQueued(queuePlace) {
  if (!queuePlace) return 'Queued'

  return `Queued, ${placeInLine(queuePlace)}`
}

export function describeReviewAgain(pullRequest, { reviews, queuePlace }) {
  if (isPullRequestClosed(pullRequest)) return null
  if (reviews.some(review => review.status === REVIEW_STATUS_RUNNING)) return { label: 'Reviewing now', isBusy: true }
  if (reviews.some(review => review.status === REVIEW_STATUS_QUEUED)) {
    return { label: describeQueued(queuePlace), isBusy: true }
  }

  return { label: 'Review again', isBusy: false }
}
