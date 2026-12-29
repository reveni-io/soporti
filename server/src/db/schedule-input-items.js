import { and, asc, eq, gt, gte, inArray, lt, or, sql } from 'drizzle-orm'
import { SCHEDULE_INPUT_MAX_ATTEMPTS, SCHEDULE_INPUT_MAX_ITEMS, SCHEDULE_INPUT_RETRY_HOURS } from '../constants.js'
import { getDb } from './index.js'
import { scheduleInputItems, schedules } from './schema.js'

const STATUS_PENDING = 'pending'
const STATUS_DONE = 'done'
const MAX_ATTEMPTS = SCHEDULE_INPUT_MAX_ATTEMPTS
const RETRY_WINDOW_MS = SCHEDULE_INPUT_RETRY_HOURS * 60 * 60_000

function ofSchedule(scheduleId) {
  return eq(scheduleInputItems.scheduleId, scheduleId)
}

function withKeys(scheduleId, keys) {
  return and(ofSchedule(scheduleId), inArray(scheduleInputItems.itemKey, keys))
}

function toRows(scheduleId, source, items, attempts) {
  return items.map(item => ({
    scheduleId,
    source,
    itemKey: item.key,
    ref: item.ref,
    status: STATUS_PENDING,
    attempts,
  }))
}

export async function listRetryItems(scheduleId, source) {
  return getDb()
    .select({ itemKey: scheduleInputItems.itemKey, ref: scheduleInputItems.ref })
    .from(scheduleInputItems)
    .where(
      and(
        ofSchedule(scheduleId),
        eq(scheduleInputItems.source, source),
        eq(scheduleInputItems.status, STATUS_PENDING),
        lt(scheduleInputItems.attempts, MAX_ATTEMPTS)
      )
    )
    .orderBy(asc(scheduleInputItems.id))
    .limit(SCHEDULE_INPUT_MAX_ITEMS)
}

export async function findSettledKeys(scheduleId, keys) {
  if (keys.length === 0) return new Set()

  const rows = await getDb()
    .select({ itemKey: scheduleInputItems.itemKey })
    .from(scheduleInputItems)
    .where(
      and(
        withKeys(scheduleId, keys),
        or(eq(scheduleInputItems.status, STATUS_DONE), gte(scheduleInputItems.attempts, MAX_ATTEMPTS))
      )
    )

  return new Set(rows.map(row => row.itemKey))
}

export async function findGivenUpKeys(scheduleId, keys) {
  if (keys.length === 0) return new Set()

  const rows = await getDb()
    .select({ itemKey: scheduleInputItems.itemKey })
    .from(scheduleInputItems)
    .where(
      and(
        withKeys(scheduleId, keys),
        eq(scheduleInputItems.status, STATUS_PENDING),
        gte(scheduleInputItems.attempts, MAX_ATTEMPTS)
      )
    )

  return new Set(rows.map(row => row.itemKey))
}

async function findWorkedOnKeys(scheduleId, keys) {
  const rows = await getDb()
    .select({ itemKey: scheduleInputItems.itemKey })
    .from(scheduleInputItems)
    .where(
      and(
        withKeys(scheduleId, keys),
        or(gt(scheduleInputItems.attempts, 0), gt(scheduleInputItems.updatedAt, scheduleInputItems.createdAt))
      )
    )

  return rows.map(row => row.itemKey)
}

export async function startItems(scheduleId, source, items) {
  if (items.length === 0) return []

  const workedOnKeys = await findWorkedOnKeys(
    scheduleId,
    items.map(item => item.key)
  )
  await getDb()
    .insert(scheduleInputItems)
    .values(toRows(scheduleId, source, items, 1))
    .onConflictDoUpdate({
      target: [scheduleInputItems.scheduleId, scheduleInputItems.itemKey],
      set: { attempts: sql`${scheduleInputItems.attempts} + 1`, updatedAt: new Date() },
    })

  return workedOnKeys
}

export async function deferItems(scheduleId, source, items) {
  if (items.length === 0) return

  await getDb()
    .insert(scheduleInputItems)
    .values(toRows(scheduleId, source, items, 0))
    .onConflictDoNothing()
}

export async function finishItems(scheduleId, keys) {
  if (keys.length === 0) return

  await getDb()
    .update(scheduleInputItems)
    .set({ status: STATUS_DONE, updatedAt: new Date() })
    .where(withKeys(scheduleId, keys))
}

export async function spendAttempt(scheduleId, keys) {
  if (keys.length === 0) return

  await getDb()
    .update(scheduleInputItems)
    .set({ attempts: sql`${scheduleInputItems.attempts} + 1`, updatedAt: new Date() })
    .where(withKeys(scheduleId, keys))
}

export async function settleTemporaryFailures(scheduleId, keys, now = new Date()) {
  if (keys.length === 0) return

  const firstSeenSince = new Date(now.getTime() - RETRY_WINDOW_MS)

  await getDb()
    .update(scheduleInputItems)
    .set({ attempts: sql`greatest(${scheduleInputItems.attempts} - 1, 0)`, updatedAt: now })
    .where(and(withKeys(scheduleId, keys), gte(scheduleInputItems.createdAt, firstSeenSince)))
  await getDb()
    .update(scheduleInputItems)
    .set({ attempts: MAX_ATTEMPTS, updatedAt: now })
    .where(and(withKeys(scheduleId, keys), lt(scheduleInputItems.createdAt, firstSeenSince)))
}

export async function retireItems(scheduleId, keys) {
  if (keys.length === 0) return

  await getDb()
    .update(scheduleInputItems)
    .set({ attempts: MAX_ATTEMPTS, updatedAt: new Date() })
    .where(withKeys(scheduleId, keys))
}

export async function pruneItems(scheduleId, before) {
  await getDb()
    .delete(scheduleInputItems)
    .where(and(ofSchedule(scheduleId), lt(scheduleInputItems.updatedAt, before)))
}

export async function resetInputProgress(scheduleId) {
  await getDb().transaction(async tx => {
    await tx.update(schedules).set({ inputCheckedAt: null }).where(eq(schedules.id, scheduleId))
    await tx
      .delete(scheduleInputItems)
      .where(and(ofSchedule(scheduleId), eq(scheduleInputItems.status, STATUS_PENDING)))
  })
}
