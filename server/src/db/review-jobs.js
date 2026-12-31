import { and, asc, eq, gte, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { reviewJobs } from './schema.js'

const QUEUED = 'queued'
const RUNNING = 'running'
const IN_FLIGHT = 'in-flight'
const REVIEW_JOB_LOCK_NAMESPACE = 72_043

const MATCHED_COLUMNS = {
  id: reviewJobs.id,
  dedupeKey: reviewJobs.dedupeKey,
  status: reviewJobs.status,
  notBefore: reviewJobs.notBefore,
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

function isFree(busySupersedeKeys) {
  if (busySupersedeKeys.length === 0) return undefined

  return or(isNull(reviewJobs.supersedeKey), notInArray(reviewJobs.supersedeKey, busySupersedeKeys))
}

export async function saveReviewJob(job) {
  const now = new Date()

  return getDb().transaction(async tx => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(${REVIEW_JOB_LOCK_NAMESPACE}, hashtext(${job.supersedeKey ?? job.dedupeKey}))`
    )

    const rows = await tx.select(MATCHED_COLUMNS).from(reviewJobs).where(matchesJob(job)).for('update')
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
      .returning({ id: reviewJobs.id, job: reviewJobs.job })

    return claimed
  })
}

export async function requeueInterruptedReviewJobs(maxAttempts) {
  return getDb().transaction(async tx => {
    const abandoned = await tx
      .delete(reviewJobs)
      .where(and(eq(reviewJobs.status, RUNNING), gte(reviewJobs.attempts, maxAttempts)))
      .returning({ job: reviewJobs.job })
    const requeued = await tx
      .update(reviewJobs)
      .set({ status: QUEUED, startedAt: null })
      .where(eq(reviewJobs.status, RUNNING))
      .returning({ id: reviewJobs.id })

    return { abandoned: abandoned.map(row => row.job), requeued: requeued.length }
  })
}

export async function findReviewJobIds(ids) {
  const rows = await getDb().select({ id: reviewJobs.id }).from(reviewJobs).where(inArray(reviewJobs.id, ids))

  return new Set(rows.map(row => row.id))
}

export async function deleteReviewJob(id) {
  await getDb().delete(reviewJobs).where(eq(reviewJobs.id, id))
}
