import { and, eq, gt, inArray, isNotNull, isNull, lte, not, or, sql } from 'drizzle-orm'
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

const UNANSWERED_FOR = sql.raw(`interval '24 hours'`)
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
const IS_UNANSWERED_FINDING = and(
  eq(prReviewFindings.placement, REVIEW_FINDING_THREAD),
  isNotNull(prReviewFindings.githubCommentId),
  isNotNull(prReviews.finishedAt),
  inArray(reviewedPullRequests.state, NOTICED_STATES),
  eq(NOTICED_ANSWER_STATE, REVIEW_ANSWER_UNANSWERED),
  not(HAS_REPLY_BEING_READ)
)
const WAITED_UNTIL = sql`${prReviews.finishedAt} + ${UNANSWERED_FOR}`
const FINDING_DUE_AT = sql`case when ${reviewedPullRequests.state} = ${PR_STATE_MERGED} and ${reviewedPullRequests.mergedAt} is not null then least(${WAITED_UNTIL}, ${reviewedPullRequests.mergedAt}) else ${WAITED_UNTIL} end`

const IS_AFTER_REVIEW = sql`(${otherReviews.requestedAt} > ${prReviews.requestedAt} or (${otherReviews.requestedAt} = ${prReviews.requestedAt} and ${otherReviews.id} > ${prReviews.id}))`
const HAS_LATER_OR_UNFINISHED_REVIEW = sql`exists (select 1 from ${prReviews} ${otherReviews} where ${otherReviews.pullRequestId} = ${prReviews.pullRequestId} and ${otherReviews.status} <> ${REVIEW_STATUS_CANCELLED} and (${inArray(otherReviews.status, UNFINISHED_STATUSES)} or ${IS_AFTER_REVIEW}))`
const IS_LAST_FAILED_REVIEW = and(
  eq(prReviews.status, REVIEW_STATUS_FAILED),
  inArray(reviewedPullRequests.state, NOTICED_STATES),
  or(
    eq(reviewedPullRequests.state, PR_STATE_OPEN),
    and(eq(prReviews.recovered, false), isNull(prReviews.textFindings))
  ),
  not(HAS_LATER_OR_UNFINISHED_REVIEW)
)
const FAILED_AT = sql`coalesce(${prReviews.finishedAt}, ${prReviews.requestedAt})`

function listUnansweredFindings(now) {
  return getDb()
    .select({
      pullRequestId: reviewedPullRequests.id,
      dismissedUntil: reviewedPullRequests.attentionDismissedUntil,
      findingId: prReviewFindings.id,
      severity: prReviewFindings.finalSeverity,
      publishedAt: prReviews.finishedAt,
      dueAt: FINDING_DUE_AT.mapWith(prReviews.finishedAt),
    })
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(and(IS_UNANSWERED_FINDING, lte(FINDING_DUE_AT, now)))
}

function listLastFailedReviews(now) {
  return getDb()
    .select({
      pullRequestId: reviewedPullRequests.id,
      dismissedUntil: reviewedPullRequests.attentionDismissedUntil,
      failedAt: FAILED_AT.mapWith(prReviews.finishedAt),
    })
    .from(prReviews)
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(and(IS_LAST_FAILED_REVIEW, lte(FAILED_AT, now)))
}

function lastFindingDueAt(now) {
  return sql`(select max(${FINDING_DUE_AT}) from ${prReviewFindings} inner join ${prReviews} on ${prReviews.id} = ${prReviewFindings.reviewId} where ${prReviews.pullRequestId} = ${reviewedPullRequests.id} and ${IS_UNANSWERED_FINDING} and ${FINDING_DUE_AT} <= ${now})`
}

function lastFailedAt(now) {
  return sql`(select max(${FAILED_AT}) from ${prReviews} where ${prReviews.pullRequestId} = ${reviewedPullRequests.id} and ${IS_LAST_FAILED_REVIEW} and ${FAILED_AT} <= ${now})`
}

function earliest(dates) {
  return dates.reduce((first, date) => (date < first ? date : first))
}

function latest(dates) {
  return dates.reduce((last, date) => (date > last ? date : last))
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

function entryOf(entries, { pullRequestId, dismissedUntil }) {
  if (!entries.has(pullRequestId)) entries.set(pullRequestId, { findings: [], failedAt: null, dismissedUntil })

  return entries.get(pullRequestId)
}

function isStillDismissed({ noticeAt }, { dismissedUntil }) {
  return Boolean(dismissedUntil) && noticeAt <= dismissedUntil
}

function describeNotices(entries) {
  return [...entries].flatMap(([pullRequestId, entry]) => {
    const attention = describeAttention(entry)

    return isStillDismissed(attention, entry) ? [] : [[pullRequestId, attention]]
  })
}

export async function findNeedsAttention(now) {
  const [findings, failures] = await Promise.all([listUnansweredFindings(now), listLastFailedReviews(now)])
  const entries = new Map()

  for (const finding of findings) entryOf(entries, finding).findings.push(finding)
  for (const failure of failures) entryOf(entries, failure).failedAt = failure.failedAt

  return new Map(describeNotices(entries))
}

export async function countNeedsAttention(now) {
  const noticeAt = sql`greatest(${lastFindingDueAt(now)}, ${lastFailedAt(now)})`
  const [row] = await getDb()
    .select({ count: sql`count(*)::int`.mapWith(Number) })
    .from(reviewedPullRequests)
    .where(
      and(
        inArray(reviewedPullRequests.state, NOTICED_STATES),
        isNotNull(noticeAt),
        or(
          isNull(reviewedPullRequests.attentionDismissedUntil),
          gt(noticeAt, reviewedPullRequests.attentionDismissedUntil)
        )
      )
    )

  return row.count
}

export async function dismissAttention({ repoFullName, prNumber }, { until, by }) {
  const { attentionDismissedBy, attentionDismissedUntil } = reviewedPullRequests
  const isLater = sql`(${attentionDismissedUntil} is null or ${attentionDismissedUntil} < ${until})`
  const [dismissed] = await getDb()
    .update(reviewedPullRequests)
    .set({
      attentionDismissedBy: sql`case when ${isLater} then ${by} else ${attentionDismissedBy} end`,
      attentionDismissedUntil: sql`greatest(${attentionDismissedUntil}, ${until})`,
    })
    .where(and(eq(reviewedPullRequests.repoFullName, repoFullName), eq(reviewedPullRequests.prNumber, prNumber)))
    .returning({ id: reviewedPullRequests.id })

  return Boolean(dismissed)
}
