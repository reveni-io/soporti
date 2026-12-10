import { and, asc, desc, eq, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { SCHEDULE_ONCE, SCHEDULE_STATUS_ERROR } from '../constants.js'
import { getDb } from './index.js'
import { scheduleShares, schedules, users } from './schema.js'
import { userDisplayName } from './users.js'

const STALE_RUN_MS = 3 * 60 * 60_000

const scheduleColumns = {
  id: schedules.id,
  title: schedules.title,
  question: schedules.question,
  sources: schedules.sources,
  profile: schedules.profile,
  frequency: schedules.frequency,
  minute: schedules.minute,
  hour: schedules.hour,
  weekday: schedules.weekday,
  monthDay: schedules.monthDay,
  timezone: schedules.timezone,
  paused: schedules.paused,
  nextRunAt: schedules.nextRunAt,
  lastRunAt: schedules.lastRunAt,
  lastStatus: schedules.lastStatus,
  lastError: schedules.lastError,
}

const runnableColumns = {
  ...scheduleColumns,
  userId: schedules.userId,
  botId: schedules.botId,
  runDate: schedules.runDate,
  lastResult: schedules.lastResult,
}

function isOwner(userId) {
  return sql`${schedules.userId} = ${userId}`
}

function viewerColumns(userId) {
  return {
    isOwner: isOwner(userId),
    ownerName: userDisplayName(),
    sharedCount: sql`(select count(*)::int from ${scheduleShares} where ${scheduleShares.scheduleId} = ${schedules.id})`,
  }
}

function ownedSchedule(id, userId) {
  return and(eq(schedules.id, id), eq(schedules.userId, userId), isNull(schedules.botId))
}

function ownedSchedules(userId) {
  return and(eq(schedules.userId, userId), isNull(schedules.botId))
}

function sharedWith(userId) {
  return sql`exists (select 1 from ${scheduleShares} where ${scheduleShares.scheduleId} = ${schedules.id} and ${scheduleShares.userId} = ${userId})`
}

function accessibleSchedules(userId) {
  return and(isNull(schedules.botId), or(eq(schedules.userId, userId), sharedWith(userId)))
}

function accessibleSchedule(id, userId) {
  return and(eq(schedules.id, id), accessibleSchedules(userId))
}

function selectWithOwner(columns) {
  return getDb().select(columns).from(schedules).innerJoin(users, eq(users.id, schedules.userId))
}

async function findAccessibleSchedule(columns, id, userId) {
  const [row] = await selectWithOwner(columns).where(accessibleSchedule(id, userId)).limit(1)
  return row ?? null
}

function findSchedule(id, userId) {
  return findAccessibleSchedule({ ...scheduleColumns, ...viewerColumns(userId) }, id, userId)
}

export async function listSchedules(userId) {
  return selectWithOwner({ ...scheduleColumns, ...viewerColumns(userId) })
    .where(accessibleSchedules(userId))
    .orderBy(desc(isOwner(userId)), asc(schedules.paused), asc(schedules.nextRunAt), asc(schedules.id))
}

export async function getSchedule(id, userId) {
  return findAccessibleSchedule({ ...runnableColumns, ...viewerColumns(userId) }, id, userId)
}

export async function countSchedules(userId) {
  const [row] = await getDb()
    .select({ total: sql`count(*)::int` })
    .from(schedules)
    .where(ownedSchedules(userId))
  return row?.total ?? 0
}

export async function createSchedule(userId, schedule) {
  const [row] = await getDb()
    .insert(schedules)
    .values({ ...schedule, userId })
    .returning({ id: schedules.id })

  return findSchedule(row.id, userId)
}

async function updateWhere(predicate, changes, userId) {
  const [row] = await getDb()
    .update(schedules)
    .set({ ...changes, updatedAt: new Date() })
    .where(predicate)
    .returning({ id: schedules.id })
  if (!row) return null

  return findSchedule(row.id, userId)
}

export async function updateSchedule(id, userId, schedule) {
  return updateWhere(ownedSchedule(id, userId), schedule, userId)
}

function selectOwnedId(db, id, userId) {
  return db.select({ id: schedules.id }).from(schedules).where(ownedSchedule(id, userId))
}

export async function listScheduleShares(id, userId) {
  const [owned] = await selectOwnedId(getDb(), id, userId).limit(1)
  if (!owned) return null

  const rows = await getDb()
    .select({ userId: scheduleShares.userId })
    .from(scheduleShares)
    .where(eq(scheduleShares.scheduleId, id))
    .orderBy(asc(scheduleShares.userId))

  return rows.map(row => row.userId)
}

async function replaceShares(tx, id, userId, userIds) {
  const [owned] = await selectOwnedId(tx, id, userId).for('update')
  if (!owned) return false

  await tx.delete(scheduleShares).where(eq(scheduleShares.scheduleId, id))
  if (userIds.length > 0) {
    await tx.insert(scheduleShares).values(userIds.map(sharedUserId => ({ scheduleId: id, userId: sharedUserId })))
  }

  return true
}

export async function setScheduleShares(id, userId, userIds) {
  const isReplaced = await getDb().transaction(tx => replaceShares(tx, id, userId, userIds))
  if (!isReplaced) return null

  return findSchedule(id, userId)
}

export async function setSchedulePaused(id, userId, { paused, nextRunAt }) {
  return updateWhere(accessibleSchedule(id, userId), { paused, nextRunAt }, userId)
}

export async function deleteSchedule(id, userId) {
  const [row] = await getDb().delete(schedules).where(ownedSchedule(id, userId)).returning({ id: schedules.id })
  return Boolean(row)
}

async function advanceClaimedSchedule(tx, schedule, nextRunFor) {
  const now = new Date()
  const claim = { runningSince: now, updatedAt: now }

  if (schedule.frequency === SCHEDULE_ONCE) {
    await tx.update(schedules).set(claim).where(eq(schedules.id, schedule.id))
    return
  }

  await tx
    .update(schedules)
    .set({ ...claim, nextRunAt: nextRunFor(schedule) })
    .where(eq(schedules.id, schedule.id))
}

function isNotRunning() {
  return or(isNull(schedules.runningSince), lt(schedules.runningSince, new Date(Date.now() - STALE_RUN_MS)))
}

export async function claimDueSchedules(limit, nextRunFor) {
  return getDb().transaction(async tx => {
    const due = await tx
      .select(runnableColumns)
      .from(schedules)
      .where(and(lte(schedules.nextRunAt, new Date()), eq(schedules.paused, false), isNotRunning()))
      .orderBy(asc(schedules.nextRunAt))
      .limit(limit)
      .for('update', { skipLocked: true })

    for (const schedule of due) {
      await advanceClaimedSchedule(tx, schedule, nextRunFor)
    }

    return due
  })
}

export async function finishScheduleRun(schedule, { status, error = null }) {
  if (schedule.frequency === SCHEDULE_ONCE) {
    await getDb().delete(schedules).where(eq(schedules.id, schedule.id))
    return
  }

  await getDb()
    .update(schedules)
    .set({
      lastStatus: status,
      lastError: error,
      lastRunAt: sql`coalesce(${schedules.runningSince}, now())`,
      runningSince: null,
      requeued: false,
      updatedAt: new Date(),
    })
    .where(eq(schedules.id, schedule.id))
}

export async function requeueInterruptedSchedules(abandonedError) {
  return getDb().transaction(async tx => {
    const isInterrupted = isNotNull(schedules.runningSince)
    const now = new Date()

    const requeued = await tx
      .update(schedules)
      .set({ nextRunAt: now, runningSince: null, requeued: true, updatedAt: now })
      .where(and(isInterrupted, eq(schedules.requeued, false)))
      .returning({ id: schedules.id })

    const droppedOnce = await tx
      .delete(schedules)
      .where(and(isInterrupted, eq(schedules.frequency, SCHEDULE_ONCE)))
      .returning({ id: schedules.id })

    const abandoned = await tx
      .update(schedules)
      .set({
        lastStatus: SCHEDULE_STATUS_ERROR,
        lastError: abandonedError,
        lastRunAt: sql`${schedules.runningSince}`,
        runningSince: null,
        requeued: false,
        updatedAt: now,
      })
      .where(isInterrupted)
      .returning({ id: schedules.id })

    return { requeued: requeued.length, abandoned: droppedOnce.length + abandoned.length }
  })
}

export async function markManualScheduleRun(id, { status, error = null }) {
  const now = new Date()

  await getDb()
    .update(schedules)
    .set({ lastStatus: status, lastError: error, lastRunAt: now, updatedAt: now })
    .where(eq(schedules.id, id))
}
