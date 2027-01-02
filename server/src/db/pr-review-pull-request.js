import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings, prReviews, reviewedPullRequests } from './schema.js'
import { PULL_REQUEST_COLUMNS, REVIEW_REQUEST_COLUMNS, whoAsked } from './pr-review-list.js'
import { FINDING_ANSWER_STATE } from './pr-review-threads.js'
import {
  REVIEW_FINDING_THREAD,
  REVIEW_PUBLISHED_PLACEMENTS,
  REVIEW_SEVERITIES,
  REVIEW_STATUS_DONE,
} from '../constants.js'

const PULL_REQUEST_FACTS = ['summary', 'risk', 'effort', 'ciState']

const PULL_REQUEST_PAGE_COLUMNS = {
  ...PULL_REQUEST_COLUMNS,
  branch: reviewedPullRequests.branch,
  changedFiles: reviewedPullRequests.changedFiles,
  additions: reviewedPullRequests.additions,
  deletions: reviewedPullRequests.deletions,
}

const REVIEW_COLUMNS = {
  ...REVIEW_REQUEST_COLUMNS,
  step: prReviews.step,
  headSha: prReviews.headSha,
  approved: prReviews.approved,
  reviewUrl: prReviews.reviewUrl,
  recovered: prReviews.recovered,
  textFindings: prReviews.textFindings,
  summary: prReviews.summary,
  risk: prReviews.risk,
  effort: prReviews.effort,
  ciState: prReviews.ciState,
}

const FINDING_COLUMNS = {
  id: prReviewFindings.id,
  reviewId: prReviewFindings.reviewId,
  severity: prReviewFindings.finalSeverity,
  category: prReviewFindings.category,
  path: prReviewFindings.path,
  startLine: prReviewFindings.startLine,
  line: prReviewFindings.line,
  title: prReviewFindings.title,
  body: prReviewFindings.body,
  suggestion: prReviewFindings.suggestion,
  placement: prReviewFindings.placement,
  githubCommentId: prReviewFindings.githubCommentId,
  fixedCheckedSha: prReviewFindings.fixedCheckedSha,
  fixedCheckedAt: prReviewFindings.fixedCheckedAt,
  checks: prReviewFindings.checks,
  state: FINDING_ANSWER_STATE,
}

const REPLY_COLUMNS = {
  id: prReviewFindingReplies.id,
  findingId: prReviewFindingReplies.findingId,
  author: prReviewFindingReplies.author,
  body: prReviewFindingReplies.body,
  url: prReviewFindingReplies.url,
  createdAt: prReviewFindingReplies.githubCreatedAt,
  decision: prReviewFindingReplies.decision,
}

function isOfPullRequest(pullRequestId) {
  return eq(prReviews.pullRequestId, pullRequestId)
}

function listReviews(pullRequestId) {
  return getDb()
    .select(REVIEW_COLUMNS)
    .from(prReviews)
    .where(isOfPullRequest(pullRequestId))
    .orderBy(desc(prReviews.requestedAt), desc(prReviews.id))
}

function listFindings(pullRequestId) {
  return getDb()
    .select(FINDING_COLUMNS)
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .where(and(isOfPullRequest(pullRequestId), inArray(prReviewFindings.placement, REVIEW_PUBLISHED_PLACEMENTS)))
    .orderBy(asc(prReviewFindings.id))
}

function listReplies(pullRequestId) {
  return getDb()
    .select(REPLY_COLUMNS)
    .from(prReviewFindingReplies)
    .innerJoin(prReviewFindings, eq(prReviewFindings.id, prReviewFindingReplies.findingId))
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .where(
      and(
        isOfPullRequest(pullRequestId),
        eq(prReviewFindings.placement, REVIEW_FINDING_THREAD),
        isNull(prReviewFindingReplies.deletedAt)
      )
    )
    .orderBy(asc(prReviewFindingReplies.githubCreatedAt), asc(prReviewFindingReplies.id))
}

function severityRank(finding) {
  const rank = REVIEW_SEVERITIES.indexOf(finding.severity)

  return rank === -1 ? REVIEW_SEVERITIES.length : rank
}

function bySeverity(finding, other) {
  return severityRank(finding) - severityRank(other)
}

function describeCheck({ focus, verdict, checked, evidence }) {
  return { focus, verdict, checked, evidence }
}

function describeReply({ id, author, body, url, createdAt, decision }) {
  return { id, author, body, url, createdAt, decision }
}

function describeFinding(finding, reviews) {
  const { id, severity, category, path, startLine, line, title, body, suggestion, placement, reviewId } = finding

  return {
    id,
    severity,
    category,
    path,
    startLine,
    line,
    title,
    body,
    suggestion,
    placement,
    postedAt: reviews.find(review => review.id === reviewId).finishedAt,
    checks: finding.checks.map(describeCheck),
  }
}

function describeThreadedFinding(finding, { reviews, replies }) {
  const { state, githubCommentId, fixedCheckedSha, fixedCheckedAt } = finding

  return {
    ...describeFinding(finding, reviews),
    state,
    githubCommentId,
    fixedCheckedSha,
    fixedCheckedAt,
    replies: replies.filter(reply => reply.findingId === finding.id).map(describeReply),
  }
}

function isCheckedDuring(finding, review) {
  const { fixedCheckedAt } = finding

  if (!fixedCheckedAt || !review.startedAt || !review.finishedAt) return false

  return fixedCheckedAt >= review.startedAt && fixedCheckedAt <= review.finishedAt
}

function describeReview(review, findings) {
  const { id, status, reason, kind, requestedAt, startedAt, finishedAt, step, approved, reviewUrl, recovered } = review
  const posted = findings.filter(finding => finding.reviewId === id).length

  return {
    id,
    status,
    reason,
    kind,
    requestedBy: whoAsked(review),
    requestedAt,
    movedUpBy: review.movedUpBy,
    cancelledBy: review.cancelledBy,
    startedAt,
    finishedAt,
    step,
    commit: review.headSha,
    approved,
    reviewUrl,
    recovered,
    textFindings: review.textFindings,
    found: posted + (review.textFindings ?? 0),
    checkedFixes: findings.filter(finding => isCheckedDuring(finding, review)).length,
  }
}

function latestFact(reviews, name) {
  const withFact = reviews.find(review => review.status === REVIEW_STATUS_DONE && review[name] !== null)

  return withFact ? withFact[name] : null
}

function describePullRequest(pull, reviews) {
  const facts = PULL_REQUEST_FACTS.map(name => [name, latestFact(reviews, name)])

  return { ...pull, ...Object.fromEntries(facts) }
}

export async function findPullRequest({ repoFullName, prNumber }) {
  const sameRepo = sql`lower(${reviewedPullRequests.repoFullName}) = lower(${repoFullName})`
  const [pull] = await getDb()
    .select(PULL_REQUEST_PAGE_COLUMNS)
    .from(reviewedPullRequests)
    .where(and(sameRepo, eq(reviewedPullRequests.prNumber, prNumber)))
    .orderBy(desc(reviewedPullRequests.id))
    .limit(1)

  return pull ?? null
}

export async function findReviewedPullRequest({ repoFullName, prNumber }) {
  const pull = await findPullRequest({ repoFullName, prNumber })

  if (!pull) return null

  const [reviews, findings, replies] = await Promise.all([
    listReviews(pull.id),
    listFindings(pull.id),
    listReplies(pull.id),
  ])
  const sorted = findings.toSorted(bySeverity)
  const isThread = finding => finding.placement === REVIEW_FINDING_THREAD

  return {
    pullRequest: describePullRequest(pull, reviews),
    findings: sorted.filter(isThread).map(finding => describeThreadedFinding(finding, { reviews, replies })),
    textOnlyFindings: sorted.filter(finding => !isThread(finding)).map(finding => describeFinding(finding, reviews)),
    reviews: reviews.map(review => describeReview(review, findings)),
  }
}
