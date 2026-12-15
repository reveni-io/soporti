import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm'
import { SCHEDULE_ONCE } from '../constants.js'
import { getDb } from './index.js'
import { scheduleShares, schedules, users } from './schema.js'
import { userDisplayName } from './users.js'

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
  input: schedules.input,
}

const runnableColumns = {
  ...scheduleColumns,
  userId: schedules.userId,
  botId: schedules.botId,
  runDate: schedules.runDate,
  lastResult: schedules.lastResult,
  inputCheckedAt: schedules.inputCheckedAt,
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

export async function markInputChecked(id, checkedAt) {
  await getDb().update(schedules).set({ inputCheckedAt: checkedAt }).where(eq(schedules.id, id))
}
