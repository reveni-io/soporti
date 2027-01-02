import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { reviewJobs } from './schema.js'
import {
  cancelClosedPullRequestReviews,
  cancelReviewByAdmin,
  closeUnfinishedReview,
  lockReview,
  markReviewMovedUp,
  recordReviewRequest,
  requeueInterruptedReviews,
  startReview,
} from './pr-reviews.js'
import {
  REVIEW_REFUSED_FINISHED,
  REVIEW_REFUSED_NOT_FOUND,
  REVIEW_REFUSED_POSTING,
  REVIEW_REFUSED_STARTED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
  REVIEW_STEP_POSTING,
} from '../constants.js'

const QUEUED = 'queued'
const RUNNING = 'running'
const IN_FLIGHT = 'in-flight'
const BUSY = 'busy'
const REVIEW_JOB_LOCK_NAMESPACE = 72_043
const MOVE_UP_LOCK_KEY = 'move-up'
const AHEAD_MS = 1

const MATCHED_COLUMNS = {
  id: reviewJobs.id,
  dedupeKey: reviewJobs.dedupeKey,
  status: reviewJobs.status,
  notBefore: reviewJobs.notBefore,
  reviewId: reviewJobs.reviewId,
}

function matchesJob({ dedupeKey, supersedeKey }) {
  const sameJob = eq(reviewJobs.dedupeKey, dedupeKey)

  if (!supersedeKey) return sameJob

  return or(sameJob, eq(reviewJobs.supersedeKey, supersedeKey))
}

function isWaiting(row, now) {
  return row.status === QUEUED && row.notBefore > now
}

function startsAt(job, now) {
  const delayMs = job.delayMs > 0 ? job.delayMs : 0

  return new Date(now.getTime() + delayMs)
}

function reviewIdsOf(rows) {
  return rows.map(row => row.reviewId).filter(Boolean)
}

function withStatus(rows, status) {
  return rows.filter(row => row.status === status)
}

function isFree(busySupersedeKeys) {
  if (busySupersedeKeys.length === 0) return undefined

  return or(isNull(reviewJobs.supersedeKey), notInArray(reviewJobs.supersedeKey, busySupersedeKeys))
}

function lockJobsOf(tx, key) {
  return tx.execute(sql`select pg_advisory_xact_lock(${REVIEW_JOB_LOCK_NAMESPACE}, hashtext(${key}))`)
}

export async function saveReviewJob(job, { isExclusive = false } = {}) {
  const now = new Date()

  return getDb().transaction(async tx => {
    await lockJobsOf(tx, job.supersedeKey ?? job.dedupeKey)

    const rows = await tx.select(MATCHED_COLUMNS).from(reviewJobs).where(matchesJob(job)).for('update')

    if (isExclusive && rows.length > 0) return { accepted: false, reason: BUSY }

    const duplicate = rows.find(row => row.dedupeKey === job.dedupeKey)

    if (duplicate && !isWaiting(duplicate, now)) return { accepted: false, reason: IN_FLIGHT }

    const replacedIds = rows.map(row => row.id)

    if (replacedIds.length > 0) await tx.delete(reviewJobs).where(inArray(reviewJobs.id, replacedIds))

    const inserted = await tx
      .insert(reviewJobs)
      .values({
        dedupeKey: job.dedupeKey,
        supersedeKey: job.supersedeKey ?? null,
        job,
        status: QUEUED,
        notBefore: startsAt(job, now),
      })
      .onConflictDoNothing()
      .returning({ id: reviewJobs.id })

    if (inserted.length === 0) return { accepted: false, reason: IN_FLIGHT }

    const reviewId = await recordReviewRequest(tx, job, {
      waitingReviewIds: reviewIdsOf(withStatus(rows, QUEUED)),
      runningReviewIds: reviewIdsOf(withStatus(rows, RUNNING)),
    })

    if (reviewId) await tx.update(reviewJobs).set({ reviewId }).where(eq(reviewJobs.id, inserted[0].id))

    return { accepted: true, superseded: replacedIds.length > 0, replacedIds }
  })
}

export async function claimNextReviewJob(busySupersedeKeys) {
  return getDb().transaction(async tx => {
    const [next] = await tx
      .select({ id: reviewJobs.id })
      .from(reviewJobs)
      .where(and(eq(reviewJobs.status, QUEUED), lte(reviewJobs.notBefore, new Date()), isFree(busySupersedeKeys)))
      .orderBy(asc(reviewJobs.notBefore), asc(reviewJobs.id))
      .limit(1)
      .for('update', { skipLocked: true })

    if (!next) return null

    const [claimed] = await tx
      .update(reviewJobs)
      .set({ status: RUNNING, attempts: sql`${reviewJobs.attempts} + 1`, startedAt: new Date() })
      .where(eq(reviewJobs.id, next.id))
      .returning({ id: reviewJobs.id, job: reviewJobs.job, reviewId: reviewJobs.reviewId })
    const review = claimed.reviewId ? await startReview(tx, claimed.reviewId) : null

    return { id: claimed.id, job: claimed.job, review }
  })
}

export async function requeueInterruptedReviewJobs(maxAttempts) {
  return getDb().transaction(async tx => {
    const abandoned = await tx
      .delete(reviewJobs)
      .where(and(eq(reviewJobs.status, RUNNING), gte(reviewJobs.attempts, maxAttempts)))
      .returning({ job: reviewJobs.job, reviewId: reviewJobs.reviewId })
    const requeued = await tx
      .update(reviewJobs)
      .set({ status: QUEUED, startedAt: null })
      .where(eq(reviewJobs.status, RUNNING))
      .returning({ id: reviewJobs.id, reviewId: reviewJobs.reviewId })

    await requeueInterruptedReviews(tx, { requeuedIds: reviewIdsOf(requeued), abandonedIds: reviewIdsOf(abandoned) })

    return { abandoned: abandoned.map(row => row.job), requeued: requeued.length }
  })
}

export async function findReviewJobIds(ids) {
  const rows = await getDb().select({ id: reviewJobs.id }).from(reviewJobs).where(inArray(reviewJobs.id, ids))

  return new Set(rows.map(row => row.id))
}

export async function dropWaitingReviewJobs(supersedeKey) {
  return getDb().transaction(async tx => {
    await lockJobsOf(tx, supersedeKey)

    const dropped = await tx
      .delete(reviewJobs)
      .where(
        and(eq(reviewJobs.supersedeKey, supersedeKey), eq(reviewJobs.status, QUEUED), isNotNull(reviewJobs.reviewId))
      )
      .returning({ reviewId: reviewJobs.reviewId })

    await cancelClosedPullRequestReviews(tx, reviewIdsOf(dropped))

    return dropped.length
  })
}

export async function finishReviewJob(id, review) {
  await getDb().transaction(async tx => {
    await tx.delete(reviewJobs).where(eq(reviewJobs.id, id))

    if (review) await closeUnfinishedReview(tx, review)
  })
}

async function lockReviewAndJob(tx, reviewId) {
  const [job] = await tx
    .select({ id: reviewJobs.id, status: reviewJobs.status })
    .from(reviewJobs)
    .where(eq(reviewJobs.reviewId, reviewId))
    .for('update')
  const review = await lockReview(tx, reviewId)

  return { job: job ?? null, review }
}

function refuseCancel(review) {
  if (!review) return REVIEW_REFUSED_NOT_FOUND
  if (review.status === REVIEW_STATUS_QUEUED) return null
  if (review.status !== REVIEW_STATUS_RUNNING) return REVIEW_REFUSED_FINISHED
  if (review.step === REVIEW_STEP_POSTING) return REVIEW_REFUSED_POSTING

  return null
}

export async function cancelReviewJob(reviewId, cancelledBy) {
  return getDb().transaction(async tx => {
    const { job, review } = await lockReviewAndJob(tx, reviewId)
    const refused = refuseCancel(review)

    if (refused) return { cancelled: false, refused }

    await cancelReviewByAdmin(tx, reviewId, cancelledBy)

    if (job) await tx.delete(reviewJobs).where(eq(reviewJobs.id, job.id))

    return { cancelled: true }
  })
}

function refuseMoveUp({ job, review }) {
  if (!review) return REVIEW_REFUSED_NOT_FOUND
  if (review.status === REVIEW_STATUS_RUNNING || job?.status === RUNNING) return REVIEW_REFUSED_STARTED
  if (review.status !== REVIEW_STATUS_QUEUED || !job) return REVIEW_REFUSED_FINISHED

  return null
}

async function findQueueStart(tx, now) {
  const [first] = await tx
    .select({ notBefore: sql`min(${reviewJobs.notBefore})`.mapWith(reviewJobs.notBefore) })
    .from(reviewJobs)
    .where(eq(reviewJobs.status, QUEUED))
  const earliest = first?.notBefore ?? now

  return earliest < now ? earliest : now
}

export async function moveReviewJobUp(reviewId, movedUpBy) {
  const now = new Date()

  return getDb().transaction(async tx => {
    await lockJobsOf(tx, MOVE_UP_LOCK_KEY)

    const locked = await lockReviewAndJob(tx, reviewId)
    const refused = refuseMoveUp(locked)

    if (refused) return { moved: false, refused }

    const queueStart = await findQueueStart(tx, now)

    await tx
      .update(reviewJobs)
      .set({ notBefore: new Date(queueStart.getTime() - AHEAD_MS) })
      .where(eq(reviewJobs.id, locked.job.id))
    await markReviewMovedUp(tx, reviewId, movedUpBy)

    return { moved: true }
  })
}
