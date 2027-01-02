import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindings, prReviews, reviewJobs, reviewedPullRequests } from './schema.js'
import { FINDING_ANSWER_STATE } from './pr-review-threads.js'
import { findNeedsAttention } from './pr-review-attention.js'
import { findReviewOutcome } from './pr-review-result.js'
import { redactSecrets } from '../review/output-guard.js'
import { toContainsPattern } from '../sessions/conversation-search.js'
import {
  PR_STATE_OPEN,
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_UNANSWERED,
  REVIEW_FINDING_THREAD,
  REVIEW_JOB_RUNNING,
  REVIEW_KIND_MENTION,
  REVIEW_KIND_SYNCHRONIZE,
  REVIEW_PASS_COMPLETED,
  REVIEW_PASS_FAILED,
  REVIEW_PUBLISHED_PLACEMENTS,
  REVIEW_SEVERITIES,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
  REVIEWED_PR_TAB_ATTENTION,
  REVIEWED_PR_TAB_CLOSED,
  REVIEWED_PR_TAB_OPEN,
} from '../constants.js'

const UNFINISHED_STATUSES = [REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING]
const FINISHED_STATUSES = [REVIEW_STATUS_DONE, REVIEW_STATUS_FAILED]
const DONE_PASS_STATUSES = new Set([REVIEW_PASS_COMPLETED, REVIEW_PASS_FAILED])
const NUMBER_QUERY_RE = /^#?(\d{1,9})$/
const ANSWER_STATES = [
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_UNANSWERED,
]
const IS_THREAD = eq(prReviewFindings.placement, REVIEW_FINDING_THREAD)

const SHOWN_REVIEW_RANKS = {
  [REVIEW_STATUS_QUEUED]: 0,
  [REVIEW_STATUS_RUNNING]: 0,
  [REVIEW_STATUS_DONE]: 1,
  [REVIEW_STATUS_FAILED]: 1,
  [REVIEW_STATUS_CANCELLED]: 2,
}
const LOWEST_RANK = 3

const ACTIVITY_COLUMNS = {
  jobId: reviewJobs.id,
  jobStatus: reviewJobs.status,
  requestedAt: reviewJobs.createdAt,
  startsAt: reviewJobs.notBefore,
  startedAt: reviewJobs.startedAt,
  kind: sql`${reviewJobs.job}->>'kind'`,
  repoFullName: sql`${reviewJobs.job}->>'repoFullName'`,
  prNumber: sql`(${reviewJobs.job}->>'prNumber')::int`,
  jobTitle: sql`${reviewJobs.job}->>'title'`,
  mentionRequestedBy: sql`${reviewJobs.job}->>'requestedBy'`,
  reviewId: prReviews.id,
  requestedBy: prReviews.requestedBy,
  movedUpBy: prReviews.movedUpBy,
  restarts: prReviews.restarts,
  step: prReviews.step,
  passes: sql`case when ${reviewJobs.status} = ${REVIEW_JOB_RUNNING} then ${prReviews.passes} end`.mapWith(
    prReviews.passes
  ),
  checksDone: prReviews.checksDone,
  checksTotal: prReviews.checksTotal,
  title: reviewedPullRequests.title,
  changedFiles: reviewedPullRequests.changedFiles,
}

export const PULL_REQUEST_COLUMNS = {
  id: reviewedPullRequests.id,
  repoFullName: reviewedPullRequests.repoFullName,
  prNumber: reviewedPullRequests.prNumber,
  title: reviewedPullRequests.title,
  state: reviewedPullRequests.state,
  openedAt: reviewedPullRequests.openedAt,
  mergedAt: reviewedPullRequests.mergedAt,
  closedAt: reviewedPullRequests.closedAt,
  commitsSinceReview: reviewedPullRequests.commitsSinceReview,
  hasCommitsSinceReview: reviewedPullRequests.hasCommitsSinceReview,
}

const REVIEW_SUMMARY_COLUMNS = {
  id: prReviews.id,
  pullRequestId: prReviews.pullRequestId,
  status: prReviews.status,
  reason: prReviews.reason,
  approved: prReviews.approved,
  requestedAt: prReviews.requestedAt,
  finishedAt: prReviews.finishedAt,
  cancelledBy: prReviews.cancelledBy,
  textFindings: prReviews.textFindings,
}

const FINDING_COUNT_COLUMNS = {
  pullRequestId: prReviews.pullRequestId,
  severity: prReviewFindings.finalSeverity,
  inText: countWhere(ne(prReviewFindings.placement, REVIEW_FINDING_THREAD)),
  ...Object.fromEntries(
    ANSWER_STATES.map(state => [state, countWhere(and(IS_THREAD, eq(FINDING_ANSWER_STATE, state)))])
  ),
}

export const REVIEW_REQUEST_COLUMNS = {
  id: prReviews.id,
  status: prReviews.status,
  reason: prReviews.reason,
  kind: prReviews.kind,
  requestedBy: prReviews.requestedBy,
  requestedAt: prReviews.requestedAt,
  startedAt: prReviews.startedAt,
  finishedAt: prReviews.finishedAt,
  movedUpBy: prReviews.movedUpBy,
  cancelledBy: prReviews.cancelledBy,
}

const REVIEW_COLUMNS = {
  ...REVIEW_REQUEST_COLUMNS,
  restarts: prReviews.restarts,
  step: prReviews.step,
  steps: prReviews.steps,
  passes: prReviews.passes,
  checksDone: prReviews.checksDone,
  checksTotal: prReviews.checksTotal,
  headSha: prReviews.headSha,
  model: prReviews.model,
  inputTokens: prReviews.inputTokens,
  outputTokens: prReviews.outputTokens,
  cachedInputTokens: prReviews.cachedInputTokens,
  standards: prReviews.standards,
  stories: prReviews.stories,
  approved: prReviews.approved,
  reviewUrl: prReviews.reviewUrl,
  repoFullName: reviewedPullRequests.repoFullName,
  prNumber: reviewedPullRequests.prNumber,
  title: reviewedPullRequests.title,
  changedFiles: reviewedPullRequests.changedFiles,
  additions: reviewedPullRequests.additions,
  deletions: reviewedPullRequests.deletions,
  state: reviewedPullRequests.state,
  prHeadSha: reviewedPullRequests.headSha,
}

const OUTCOME_SOURCE_COLUMNS = {
  isPrHead: prReviews.isPrHead,
  notReviewed: prReviews.notReviewed,
  recovered: prReviews.recovered,
}

function countWhere(condition) {
  return sql`(count(*) filter (where ${condition}))::int`
}

function countDonePasses(passes) {
  return passes.filter(pass => DONE_PASS_STATUSES.has(pass.status)).length
}

export function whoAsked(row) {
  if (row.kind === REVIEW_KIND_MENTION) return row.mentionRequestedBy ?? null
  if (row.kind === REVIEW_KIND_SYNCHRONIZE) return null

  return row.requestedBy ?? null
}

function describeJob(row) {
  return {
    jobId: row.jobId,
    kind: row.kind,
    reviewId: row.reviewId,
    repoFullName: row.repoFullName,
    prNumber: row.prNumber,
    title: row.title ?? redactSecrets(row.jobTitle ?? ''),
    requestedBy: whoAsked(row),
    requestedAt: row.requestedAt,
    restarts: row.restarts ?? 0,
  }
}

function describeRunningJob(row) {
  const passes = row.passes ?? []

  return {
    ...describeJob(row),
    startedAt: row.startedAt,
    step: row.step,
    passesDone: countDonePasses(passes),
    passesTotal: passes.length,
    checksDone: row.checksDone ?? 0,
    checksTotal: row.checksTotal ?? 0,
    changedFiles: row.changedFiles,
  }
}

function describeWaitingJob(row, index) {
  return { ...describeJob(row), position: index + 1, startsAt: row.startsAt, movedUpBy: row.movedUpBy ?? null }
}

export async function listReviewActivity() {
  const [jobs, [finished]] = await Promise.all([
    getDb()
      .select(ACTIVITY_COLUMNS)
      .from(reviewJobs)
      .leftJoin(prReviews, eq(prReviews.id, reviewJobs.reviewId))
      .leftJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
      .orderBy(asc(reviewJobs.notBefore), asc(reviewJobs.id)),
    getDb()
      .select({ lastFinishedAt: sql`max(${prReviews.finishedAt})`.mapWith(prReviews.finishedAt) })
      .from(prReviews)
      .where(inArray(prReviews.status, FINISHED_STATUSES)),
  ])
  const isRunning = job => job.jobStatus === REVIEW_JOB_RUNNING

  return {
    running: jobs.filter(isRunning).map(describeRunningJob),
    waiting: jobs.filter(job => !isRunning(job)).map(describeWaitingJob),
    lastFinishedAt: finished?.lastFinishedAt ?? null,
  }
}

function matchesNumber(query) {
  const match = NUMBER_QUERY_RE.exec(query)

  return match ? eq(reviewedPullRequests.prNumber, Number(match[1])) : undefined
}

function hasThreadedFinding(severity) {
  const threaded = and(IS_THREAD, eq(prReviewFindings.finalSeverity, severity))

  return sql`${reviewedPullRequests.id} in (select ${prReviews.pullRequestId} from ${prReviewFindings} inner join ${prReviews} on ${prReviews.id} = ${prReviewFindings.reviewId} where ${threaded})`
}

function matchesFilters({ query, repo, severity }) {
  const byRepo = repo ? eq(reviewedPullRequests.repoFullName, repo) : undefined
  const byQuery = query
    ? or(ilike(reviewedPullRequests.title, toContainsPattern(query)), matchesNumber(query))
    : undefined
  const bySeverity = severity ? hasThreadedFinding(severity) : undefined

  return and(byRepo, byQuery, bySeverity)
}

function isOpen() {
  return eq(reviewedPullRequests.state, PR_STATE_OPEN)
}

function isClosed() {
  return ne(reviewedPullRequests.state, PR_STATE_OPEN)
}

function needsAttention(attentionIds) {
  return inArray(reviewedPullRequests.id, attentionIds)
}

function matchesTab(tab, attentionIds) {
  if (tab === REVIEWED_PR_TAB_OPEN) return isOpen()
  if (tab === REVIEWED_PR_TAB_CLOSED) return isClosed()
  if (tab === REVIEWED_PR_TAB_ATTENTION) return needsAttention(attentionIds)

  return undefined
}

function hasUnfinishedReview() {
  const unfinished = inArray(prReviews.status, UNFINISHED_STATUSES)

  return sql`${reviewedPullRequests.id} in (select ${prReviews.pullRequestId} from ${prReviews} where ${unfinished})`
}

function shownAt() {
  const { state, openedAt, mergedAt, closedAt, createdAt } = reviewedPullRequests
  const stateChangedAt = sql`case when ${state} = ${PR_STATE_OPEN} then ${openedAt} else coalesce(${mergedAt}, ${closedAt}) end`

  return sql`coalesce(${stateChangedAt}, ${createdAt})`
}

async function countByTab(filters, attentionIds) {
  const [counts] = await getDb()
    .select({
      open: countWhere(isOpen()),
      attention: countWhere(needsAttention(attentionIds)),
      closed: countWhere(isClosed()),
      all: sql`count(*)::int`,
    })
    .from(reviewedPullRequests)
    .where(filters)

  return counts ?? { open: 0, attention: 0, closed: 0, all: 0 }
}

async function listRepos() {
  const rows = await getDb()
    .selectDistinct({ repoFullName: reviewedPullRequests.repoFullName })
    .from(reviewedPullRequests)
    .orderBy(asc(reviewedPullRequests.repoFullName))

  return rows.map(row => row.repoFullName)
}

function listPage({ tab, filters, attentionIds, page, pageSize }) {
  return getDb()
    .select(PULL_REQUEST_COLUMNS)
    .from(reviewedPullRequests)
    .where(and(matchesTab(tab, attentionIds), filters))
    .orderBy(desc(hasUnfinishedReview()), desc(shownAt()), desc(reviewedPullRequests.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)
}

async function listReviewsOf(pullRequests) {
  if (pullRequests.length === 0) return []

  const ids = pullRequests.map(pr => pr.id)

  return getDb().select(REVIEW_SUMMARY_COLUMNS).from(prReviews).where(inArray(prReviews.pullRequestId, ids))
}

function countFindingsOf(pullRequests) {
  if (pullRequests.length === 0) return []

  const ids = pullRequests.map(pr => pr.id)
  const published = inArray(prReviewFindings.placement, REVIEW_PUBLISHED_PLACEMENTS)

  return getDb()
    .select(FINDING_COUNT_COLUMNS)
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .where(and(inArray(prReviews.pullRequestId, ids), published))
    .groupBy(prReviews.pullRequestId, prReviewFindings.finalSeverity)
}

function sumOf(rows, count) {
  return rows.reduce((sum, row) => sum + count(row), 0)
}

function countThreaded(row) {
  return sumOf(ANSWER_STATES, state => row[state])
}

function countSeverity(rows, severity) {
  const ofSeverity = rows.filter(row => row.severity === severity)

  return sumOf(ofSeverity, countThreaded)
}

function describeFindingCounts(rows, reviews) {
  const recoveredInText = sumOf(reviews, review => review.textFindings ?? 0)

  return {
    bySeverity: Object.fromEntries(REVIEW_SEVERITIES.map(severity => [severity, countSeverity(rows, severity)])),
    byAnswer: Object.fromEntries(ANSWER_STATES.map(state => [state, sumOf(rows, row => row[state])])),
    inText: sumOf(rows, row => row.inText) + recoveredInText,
  }
}

function rankOf(review) {
  return SHOWN_REVIEW_RANKS[review.status] ?? LOWEST_RANK
}

function outranks(review, other) {
  if (rankOf(review) !== rankOf(other)) return rankOf(review) < rankOf(other)
  if (review.requestedAt.getTime() !== other.requestedAt.getTime()) return review.requestedAt > other.requestedAt

  return review.id > other.id
}

function pickShownReview(reviews) {
  return reviews.reduce((shown, review) => (!shown || outranks(review, shown) ? review : shown), null)
}

function describeReviewSummary(review) {
  if (!review) return null

  const { id, status, reason, approved, requestedAt, finishedAt, cancelledBy } = review

  return { id, status, reason, approved, requestedAt, finishedAt, cancelledBy }
}

function describePullRequest(pr, { reviews, findingCounts, attention }) {
  const own = reviews.filter(review => review.pullRequestId === pr.id)
  const ownCounts = findingCounts.filter(row => row.pullRequestId === pr.id)

  return {
    id: pr.id,
    repoFullName: pr.repoFullName,
    prNumber: pr.prNumber,
    title: pr.title,
    state: pr.state,
    openedAt: pr.openedAt,
    mergedAt: pr.mergedAt,
    closedAt: pr.closedAt,
    commitsSinceReview: pr.commitsSinceReview,
    hasCommitsSinceReview: pr.hasCommitsSinceReview,
    reviewsDone: own.filter(review => review.status === REVIEW_STATUS_DONE).length,
    review: describeReviewSummary(pickShownReview(own)),
    findings: describeFindingCounts(ownCounts, own),
    attention: attention.get(pr.id) ?? null,
  }
}

export async function listReviewedPullRequests({ tab, query, repo, severity, page, pageSize, now }) {
  const filters = matchesFilters({ query, repo, severity })
  const attention = await findNeedsAttention(now)
  const attentionIds = [...attention.keys()]
  const [matching, pullRequests, repos] = await Promise.all([
    countByTab(filters, attentionIds),
    listPage({ tab, filters, attentionIds, page, pageSize }),
    listRepos(),
  ])
  const [reviews, findingCounts] = await Promise.all([listReviewsOf(pullRequests), countFindingsOf(pullRequests)])

  return {
    pullRequests: pullRequests.map(pr => describePullRequest(pr, { reviews, findingCounts, attention })),
    counts: { ...matching, attention: attention.size },
    total: matching[tab],
    repos,
  }
}

function describePass(pass, posted) {
  const { lens, part, parts, paths, status, startedAt, durationMs, proposed, wrappedUp = null } = pass

  return { lens, part, parts, paths, status, startedAt, durationMs, proposed, wrappedUp, posted }
}

function describeStep({ name, startedAt, durationMs }) {
  return { name, startedAt, durationMs }
}

function describeReview(row, { result, gaps, postedByPass }) {
  const isUnfinished = UNFINISHED_STATUSES.includes(row.status)
  const { prHeadSha, headSha, steps, passes, ...fields } = row

  return {
    ...fields,
    requestedBy: whoAsked(row),
    commit: headSha ?? (isUnfinished ? prHeadSha : null),
    steps: steps.map(describeStep),
    passes: passes.map((pass, position) => describePass(pass, postedByPass?.[position] ?? null)),
    result,
    gaps,
  }
}

export async function findReview(id) {
  const [row] = await getDb()
    .select({ ...REVIEW_COLUMNS, source: OUTCOME_SOURCE_COLUMNS })
    .from(prReviews)
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(eq(prReviews.id, id))
    .limit(1)

  if (!row) return null

  const { source, ...review } = row

  return describeReview(review, await findReviewOutcome({ ...review, ...source }))
}
