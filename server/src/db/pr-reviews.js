import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviews, reviewedPullRequests } from './schema.js'
import { redactSecrets } from '../review/output-guard.js'
import {
  REVIEW_CANCELLED_SUPERSEDED,
  REVIEW_FAILURE_OTHER,
  REVIEW_FAILURE_RESTARTS,
  REVIEW_KIND_MENTION,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
} from '../constants.js'

const UNFINISHED_STATUSES = [REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING]

function isCurrentRun({ id, attempt }) {
  return and(eq(prReviews.id, id), eq(prReviews.status, REVIEW_STATUS_RUNNING), eq(prReviews.attempt, attempt))
}

function wasRunning(ids) {
  return and(inArray(prReviews.id, ids), eq(prReviews.status, REVIEW_STATUS_RUNNING))
}

async function upsertPullRequest(tx, { repoFullName, prNumber, title }, now) {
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
    .set(request)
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

export async function updateRunningReview(run, fields) {
  await getDb()
    .update(prReviews)
    .set({ ...fields, updatedAt: new Date() })
    .where(isCurrentRun(run))
}
