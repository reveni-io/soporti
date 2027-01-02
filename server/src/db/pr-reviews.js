import { and, desc, eq, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviews, reviewedPullRequests } from './schema.js'
import { redactSecrets } from '../review/output-guard.js'
import {
  COMPARE_ANCESTOR_STATUSES,
  COMPARE_BEHIND_STATUS,
  PR_STATE_MERGED,
  REVIEW_CANCELLED_BY_ADMIN,
  REVIEW_CANCELLED_PR_CLOSED,
  REVIEW_CANCELLED_SUPERSEDED,
  REVIEW_FAILURE_OTHER,
  REVIEW_FAILURE_RESTARTS,
  REVIEW_KIND_MENTION,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
} from '../constants.js'

const UNFINISHED_STATUSES = [REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING]

export function isCurrentRun({ id, attempt }) {
  return and(eq(prReviews.id, id), eq(prReviews.status, REVIEW_STATUS_RUNNING), eq(prReviews.attempt, attempt))
}

function wasRunning(ids) {
  return and(inArray(prReviews.id, ids), eq(prReviews.status, REVIEW_STATUS_RUNNING))
}

export async function upsertPullRequest(tx, { repoFullName, prNumber, title }, now) {
  const [row] = await tx
    .insert(reviewedPullRequests)
    .values({ repoFullName, prNumber, title: redactSecrets(title ?? '') })
    .onConflictDoUpdate({
      target: [reviewedPullRequests.repoFullName, reviewedPullRequests.prNumber],
      set: { title: sql`coalesce(nullif(excluded.title, ''), ${reviewedPullRequests.title})`, updatedAt: now },
    })
    .returning({ id: reviewedPullRequests.id })

  return row.id
}

async function cancelSupersededReviews(tx, ids, now) {
  if (ids.length === 0) return

  await tx
    .update(prReviews)
    .set({ status: REVIEW_STATUS_CANCELLED, reason: REVIEW_CANCELLED_SUPERSEDED, finishedAt: now, updatedAt: now })
    .where(and(inArray(prReviews.id, ids), inArray(prReviews.status, UNFINISHED_STATUSES)))
}

async function reuseWaitingReview(tx, id, request) {
  if (!id) return null

  const [reused] = await tx
    .update(prReviews)
    .set({ ...request, movedUpBy: null })
    .where(and(eq(prReviews.id, id), eq(prReviews.status, REVIEW_STATUS_QUEUED)))
    .returning({ id: prReviews.id })

  return reused?.id ?? null
}

export async function recordReviewRequest(tx, job, { waitingReviewIds, runningReviewIds }) {
  if (job.kind === REVIEW_KIND_MENTION) return null

  const now = new Date()
  const [reusableId, ...staleIds] = waitingReviewIds
  const request = { kind: job.kind, requestedBy: job.requestedBy ?? null, requestedAt: now, updatedAt: now }

  await cancelSupersededReviews(tx, [...runningReviewIds, ...staleIds], now)

  const reusedId = await reuseWaitingReview(tx, reusableId, request)
  if (reusedId) return reusedId

  const pullRequestId = await upsertPullRequest(tx, job, now)
  const [created] = await tx
    .insert(prReviews)
    .values({ ...request, pullRequestId, status: REVIEW_STATUS_QUEUED })
    .returning({ id: prReviews.id })

  return created.id
}

export async function startReview(tx, id) {
  const now = new Date()

  const [started] = await tx
    .update(prReviews)
    .set({
      status: REVIEW_STATUS_RUNNING,
      attempt: sql`${prReviews.attempt} + 1`,
      startedAt: now,
      step: null,
      steps: [],
      passes: [],
      checksDone: 0,
      checksTotal: 0,
      notReviewed: null,
      updatedAt: now,
    })
    .where(and(eq(prReviews.id, id), eq(prReviews.status, REVIEW_STATUS_QUEUED)))
    .returning({ id: prReviews.id, attempt: prReviews.attempt })

  return started ?? null
}

export async function requeueInterruptedReviews(tx, { requeuedIds, abandonedIds }) {
  const now = new Date()
  const restarts = sql`${prReviews.restarts} + 1`

  if (requeuedIds.length > 0) {
    await tx
      .update(prReviews)
      .set({ status: REVIEW_STATUS_QUEUED, restarts, startedAt: null, updatedAt: now })
      .where(wasRunning(requeuedIds))
  }

  if (abandonedIds.length > 0) {
    await tx
      .update(prReviews)
      .set({ status: REVIEW_STATUS_FAILED, reason: REVIEW_FAILURE_RESTARTS, restarts, finishedAt: now, updatedAt: now })
      .where(wasRunning(abandonedIds))
  }
}

export async function closeUnfinishedReview(tx, run) {
  const now = new Date()

  await tx
    .update(prReviews)
    .set({ status: REVIEW_STATUS_FAILED, reason: REVIEW_FAILURE_OTHER, finishedAt: now, updatedAt: now })
    .where(isCurrentRun(run))
}

function toDate(value) {
  if (value === undefined) return undefined

  return value ? new Date(value) : null
}

function describePullRequest(pr) {
  const fields = {
    title: pr.title && redactSecrets(pr.title),
    branch: pr.head?.ref && redactSecrets(pr.head.ref),
    changedFiles: pr.changed_files,
    additions: pr.additions,
    deletions: pr.deletions,
    headSha: pr.head?.sha,
    state: pr.merged_at ? PR_STATE_MERGED : pr.state,
    openedAt: toDate(pr.created_at),
    mergedAt: toDate(pr.merged_at),
    closedAt: toDate(pr.closed_at),
    githubUpdatedAt: toDate(pr.updated_at),
  }

  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
}

function describeCommitsSince({ status, aheadBy }) {
  if (status === COMPARE_BEHIND_STATUS) return { commitsSinceReview: 0, hasCommitsSinceReview: false }
  if (!COMPARE_ANCESTOR_STATUSES.has(status)) return { commitsSinceReview: null, hasCommitsSinceReview: true }

  return { commitsSinceReview: aheadBy, hasCommitsSinceReview: aheadBy > 0 }
}

function isNotNewerThan(updatedAt) {
  if (!updatedAt) return undefined

  return or(
    isNull(reviewedPullRequests.githubUpdatedAt),
    lte(reviewedPullRequests.githubUpdatedAt, new Date(updatedAt))
  )
}

export async function updateStoredPullRequest(repoFullName, pr) {
  const samePullRequest = and(
    eq(reviewedPullRequests.repoFullName, repoFullName),
    eq(reviewedPullRequests.prNumber, pr.number)
  )

  const storedFields = { id: reviewedPullRequests.id, state: reviewedPullRequests.state }

  const [updated] = await getDb()
    .update(reviewedPullRequests)
    .set({ ...describePullRequest(pr), updatedAt: new Date() })
    .where(and(samePullRequest, isNotNewerThan(pr.updated_at)))
    .returning(storedFields)

  if (updated) return updated

  const [stored] = await getDb().select(storedFields).from(reviewedPullRequests).where(samePullRequest).limit(1)

  return stored ?? null
}

function doneReviewOf(pullRequestId) {
  return and(
    eq(prReviews.pullRequestId, pullRequestId),
    eq(prReviews.status, REVIEW_STATUS_DONE),
    isNotNull(prReviews.headSha)
  )
}

export async function findLastReviewedSha(pullRequestId) {
  const [last] = await getDb()
    .select({ headSha: prReviews.headSha })
    .from(prReviews)
    .where(doneReviewOf(pullRequestId))
    .orderBy(desc(prReviews.finishedAt))
    .limit(1)

  return last?.headSha ?? null
}

function isLastReviewedSha(pullRequestId, reviewedSha) {
  const latestDone = sql`where ${doneReviewOf(pullRequestId)} order by ${prReviews.finishedAt} desc limit 1`
  const lastReviewedSha = sql`(select ${prReviews.headSha} from ${prReviews} ${latestDone})`

  return sql`${lastReviewedSha} = ${reviewedSha}`
}

export async function saveCommitsSinceReview({ pullRequestId, reviewedSha, headSha }, comparison) {
  await getDb()
    .update(reviewedPullRequests)
    .set({ ...describeCommitsSince(comparison), updatedAt: new Date() })
    .where(
      and(
        eq(reviewedPullRequests.id, pullRequestId),
        eq(reviewedPullRequests.headSha, headSha),
        isLastReviewedSha(pullRequestId, reviewedSha)
      )
    )
}

export async function cancelClosedPullRequestReviews(tx, ids) {
  if (ids.length === 0) return

  const now = new Date()

  await tx
    .update(prReviews)
    .set({ status: REVIEW_STATUS_CANCELLED, reason: REVIEW_CANCELLED_PR_CLOSED, finishedAt: now, updatedAt: now })
    .where(and(inArray(prReviews.id, ids), eq(prReviews.status, REVIEW_STATUS_QUEUED)))
}

export async function completeRunningReview(run, fields) {
  const now = new Date()

  return getDb().transaction(async tx => {
    const [completed] = await tx
      .update(prReviews)
      .set({ ...fields, status: REVIEW_STATUS_DONE, updatedAt: now })
      .where(isCurrentRun(run))
      .returning({ pullRequestId: prReviews.pullRequestId, headSha: prReviews.headSha })

    if (!completed?.headSha) return null

    const [pr] = await tx
      .select({ headSha: reviewedPullRequests.headSha })
      .from(reviewedPullRequests)
      .where(eq(reviewedPullRequests.id, completed.pullRequestId))
      .for('update')
    const stored = { pullRequestId: completed.pullRequestId, reviewedSha: completed.headSha, headSha: pr?.headSha }

    if (stored.headSha !== stored.reviewedSha) return stored

    await tx
      .update(reviewedPullRequests)
      .set({ commitsSinceReview: 0, hasCommitsSinceReview: false, updatedAt: now })
      .where(eq(reviewedPullRequests.id, completed.pullRequestId))

    return null
  })
}

export async function updateRunningReview(run, fields) {
  const updated = await getDb()
    .update(prReviews)
    .set({ ...fields, updatedAt: new Date() })
    .where(isCurrentRun(run))
    .returning({ id: prReviews.id })

  return updated.length > 0
}

export async function lockReview(tx, id) {
  const [review] = await tx
    .select({ status: prReviews.status, step: prReviews.step })
    .from(prReviews)
    .where(eq(prReviews.id, id))
    .for('update')

  return review ?? null
}

export async function cancelReviewByAdmin(tx, id, cancelledBy) {
  const now = new Date()

  await tx
    .update(prReviews)
    .set({
      status: REVIEW_STATUS_CANCELLED,
      reason: REVIEW_CANCELLED_BY_ADMIN,
      cancelledBy,
      finishedAt: now,
      updatedAt: now,
    })
    .where(eq(prReviews.id, id))
}

export async function markReviewMovedUp(tx, id, movedUpBy) {
  await tx.update(prReviews).set({ movedUpBy, updatedAt: new Date() }).where(eq(prReviews.id, id))
}
