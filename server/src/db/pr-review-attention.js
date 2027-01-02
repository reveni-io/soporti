import { and, eq, inArray, isNotNull, isNull, not, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings, prReviews, reviewedPullRequests } from './schema.js'
import { FINDING_ANSWER_STATE } from './pr-review-threads.js'
import {
  GITHUB_TRUSTED_ASSOCIATIONS,
  PR_STATE_MERGED,
  PR_STATE_OPEN,
  REVIEW_ANSWER_UNANSWERED,
  REVIEW_BLOCKING_SEVERITIES,
  REVIEW_FINDING_THREAD,
  REVIEW_SEVERITIES,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
} from '../constants.js'

const UNANSWERED_FOR_MS = 24 * 60 * 60_000
const NOTICED_STATES = [PR_STATE_OPEN, PR_STATE_MERGED]
const UNFINISHED_STATUSES = [REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING]

const otherReviews = alias(prReviews, 'other_reviews')

const IS_NOTICED_FINDING = or(
  eq(reviewedPullRequests.state, PR_STATE_OPEN),
  and(
    eq(reviewedPullRequests.state, PR_STATE_MERGED),
    inArray(prReviewFindings.finalSeverity, [...REVIEW_BLOCKING_SEVERITIES]),
    eq(prReviews.recovered, false),
    isNull(prReviews.textFindings)
  )
)
const NOTICED_ANSWER_STATE = sql`case when ${IS_NOTICED_FINDING} then ${FINDING_ANSWER_STATE} end`
const HAS_REPLY_BEING_READ = sql`exists (select 1 from ${prReviewFindingReplies} where ${prReviewFindingReplies.findingId} = ${prReviewFindings.id} and ${prReviewFindingReplies.deletedAt} is null and ${prReviewFindingReplies.decision} is null and ${inArray(prReviewFindingReplies.authorAssociation, GITHUB_TRUSTED_ASSOCIATIONS)})`
const IS_AFTER_REVIEW = sql`(${otherReviews.requestedAt} > ${prReviews.requestedAt} or (${otherReviews.requestedAt} = ${prReviews.requestedAt} and ${otherReviews.id} > ${prReviews.id}))`
const HAS_LATER_OR_UNFINISHED_REVIEW = sql`exists (select 1 from ${prReviews} ${otherReviews} where ${otherReviews.pullRequestId} = ${prReviews.pullRequestId} and ${otherReviews.status} <> ${REVIEW_STATUS_CANCELLED} and (${inArray(otherReviews.status, UNFINISHED_STATUSES)} or ${IS_AFTER_REVIEW}))`

function listUnansweredFindings() {
  return getDb()
    .select({
      pullRequestId: reviewedPullRequests.id,
      state: reviewedPullRequests.state,
      mergedAt: reviewedPullRequests.mergedAt,
      findingId: prReviewFindings.id,
      severity: prReviewFindings.finalSeverity,
      publishedAt: prReviews.finishedAt,
    })
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(
      and(
        eq(prReviewFindings.placement, REVIEW_FINDING_THREAD),
        isNotNull(prReviewFindings.githubCommentId),
        isNotNull(prReviews.finishedAt),
        inArray(reviewedPullRequests.state, NOTICED_STATES),
        eq(NOTICED_ANSWER_STATE, REVIEW_ANSWER_UNANSWERED),
        not(HAS_REPLY_BEING_READ)
      )
    )
}

function listLastFailedReviews() {
  return getDb()
    .select({
      pullRequestId: reviewedPullRequests.id,
      failedAt: sql`coalesce(${prReviews.finishedAt}, ${prReviews.requestedAt})`.mapWith(prReviews.finishedAt),
    })
    .from(prReviews)
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(
      and(
        eq(prReviews.status, REVIEW_STATUS_FAILED),
        inArray(reviewedPullRequests.state, NOTICED_STATES),
        not(HAS_LATER_OR_UNFINISHED_REVIEW)
      )
    )
}

function earliest(dates) {
  return dates.reduce((first, date) => (date < first ? date : first))
}

function latest(dates) {
  return dates.reduce((last, date) => (date > last ? date : last))
}

function dueAt(finding) {
  const waited = new Date(finding.publishedAt.getTime() + UNANSWERED_FOR_MS)

  if (finding.state !== PR_STATE_MERGED || !finding.mergedAt) return waited

  return earliest([waited, finding.mergedAt])
}

function severityRank(finding) {
  const rank = REVIEW_SEVERITIES.indexOf(finding.severity)

  return rank === -1 ? REVIEW_SEVERITIES.length : rank
}

function isMoreUrgent(finding, other) {
  if (severityRank(finding) !== severityRank(other)) return severityRank(finding) < severityRank(other)
  if (finding.publishedAt.getTime() !== other.publishedAt.getTime()) return finding.publishedAt < other.publishedAt

  return finding.findingId < other.findingId
}

function mostUrgent(findings) {
  return findings.reduce((first, finding) => (!first || isMoreUrgent(finding, first) ? finding : first), null)
}

function countBySeverity(findings) {
  return Object.fromEntries(
    REVIEW_SEVERITIES.map(severity => [severity, findings.filter(finding => finding.severity === severity).length])
  )
}

function describeAttention({ findings, failedAt }) {
  const dues = [...findings.map(finding => finding.dueAt), failedAt].filter(Boolean)
  const first = mostUrgent(findings)

  return {
    noticeAt: latest(dues),
    findings: findings.length,
    bySeverity: countBySeverity(findings),
    waitingSince: first ? earliest(findings.map(finding => finding.publishedAt)) : null,
    findingId: first?.findingId ?? null,
    hasFailed: Boolean(failedAt),
  }
}

function entryOf(entries, pullRequestId) {
  if (!entries.has(pullRequestId)) entries.set(pullRequestId, { findings: [], failedAt: null })

  return entries.get(pullRequestId)
}

export async function findNeedsAttention(now) {
  const [findings, failures] = await Promise.all([listUnansweredFindings(), listLastFailedReviews()])
  const entries = new Map()

  for (const finding of findings) {
    const due = dueAt(finding)

    if (due <= now) entryOf(entries, finding.pullRequestId).findings.push({ ...finding, dueAt: due })
  }

  for (const failure of failures.filter(({ failedAt }) => failedAt <= now)) {
    entryOf(entries, failure.pullRequestId).failedAt = failure.failedAt
  }

  return new Map([...entries].map(([pullRequestId, entry]) => [pullRequestId, describeAttention(entry)]))
}
