import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm'
import { SCHEDULE_ONCE } from '../constants.js'
import { getDb } from './index.js'
import { schedules, users } from './schema.js'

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
  shared: schedules.shared,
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
    ownerName: sql`coalesce(nullif(${users.name}, ''), ${users.email}, '')`,
  }
}

function ownedSchedule(id, userId) {
  return and(eq(schedules.id, id), eq(schedules.userId, userId), isNull(schedules.botId))
}

function ownedSchedules(userId) {
  return and(eq(schedules.userId, userId), isNull(schedules.botId))
}

function accessibleSchedules(userId) {
  return and(isNull(schedules.botId), or(eq(schedules.userId, userId), eq(schedules.shared, true)))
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

export async function setScheduleShared(id, userId, shared) {
  return updateWhere(ownedSchedule(id, userId), { shared }, userId)
}

export async function setSchedulePaused(id, userId, { paused, nextRunAt }) {
  return updateWhere(accessibleSchedule(id, userId), { paused, nextRunAt }, userId)
}

export async function deleteSchedule(id, userId) {
  const [row] = await getDb().delete(schedules).where(ownedSchedule(id, userId)).returning({ id: schedules.id })
  return Boolean(row)
}

async function advanceClaimedSchedule(tx, schedule, nextRunFor) {
  if (schedule.frequency === SCHEDULE_ONCE) {
    await tx.delete(schedules).where(eq(schedules.id, schedule.id))
    return
  }

  await tx
    .update(schedules)
    .set({ nextRunAt: nextRunFor(schedule), lastRunAt: new Date(), updatedAt: new Date() })
    .where(eq(schedules.id, schedule.id))
}

export async function claimDueSchedules(limit, nextRunFor) {
  return getDb().transaction(async tx => {
    const due = await tx
      .select(runnableColumns)
      .from(schedules)
      .where(and(lte(schedules.nextRunAt, new Date()), eq(schedules.paused, false)))
      .orderBy(asc(schedules.nextRunAt))
      .limit(limit)
      .for('update', { skipLocked: true })

    for (const schedule of due) {
      await advanceClaimedSchedule(tx, schedule, nextRunFor)
    }

    return due
  })
}

export async function markScheduleRun(id, { status, error = null }) {
  await getDb()
    .update(schedules)
    .set({ lastStatus: status, lastError: error, updatedAt: new Date() })
    .where(eq(schedules.id, id))
}

export async function markManualScheduleRun(id, { status, error = null }) {
  const now = new Date()

  await getDb()
    .update(schedules)
    .set({ lastStatus: status, lastError: error, lastRunAt: now, updatedAt: now })
    .where(eq(schedules.id, id))
}
