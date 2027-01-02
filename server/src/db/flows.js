import { and, eq, isNull, lte, or, sql } from 'drizzle-orm'
import { FLOW_MAX_PER_USER } from '../constants.js'
import { getDb } from './index.js'
import { flows, users } from './schema.js'

const FLOW_COLUMNS = {
  id: flows.id,
  name: flows.name,
  enabled: flows.enabled,
  graph: flows.graph,
  savedAt: flows.savedAt,
  updatedAt: flows.updatedAt,
}

const CHECKED_FLOW_COLUMNS = {
  id: flows.id,
  userId: flows.userId,
  name: flows.name,
  graph: flows.graph,
  triggerCheckedAt: flows.triggerCheckedAt,
  watchedSince: flows.watchedSince,
}

export function flowsOfUser(userId) {
  return eq(flows.userId, userId)
}

function ownedFlow(id, userId) {
  return and(eq(flows.id, id), flowsOfUser(userId))
}

export async function listFlows(userId) {
  return getDb().select(FLOW_COLUMNS).from(flows).where(flowsOfUser(userId)).orderBy(flows.name, flows.id)
}

export async function getFlow(id, userId) {
  const [row] = await getDb().select(FLOW_COLUMNS).from(flows).where(ownedFlow(id, userId)).limit(1)

  return row ?? null
}

async function lockOwnerAndCountFlows(tx, userId) {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')

  const [row] = await tx
    .select({ total: sql`count(*)::int` })
    .from(flows)
    .where(flowsOfUser(userId))

  return row.total
}

export async function createFlow(userId, { name, graph }) {
  return getDb().transaction(async tx => {
    if ((await lockOwnerAndCountFlows(tx, userId)) >= FLOW_MAX_PER_USER) return { limitReached: true }

    const [flow] = await tx.insert(flows).values({ userId, name, graph }).returning(FLOW_COLUMNS)

    return { flow }
  })
}

function savedChanges({ name, graph, isReady, isTriggerChanged, receivedAt }, now) {
  const saved = { name, graph, savedAt: receivedAt, updatedAt: now }
  const changes = isReady ? saved : { ...saved, enabled: false }

  return isTriggerChanged ? { ...changes, triggerCheckedAt: now, watchedSince: now } : changes
}

function notSavedLater(receivedAt) {
  return or(isNull(flows.savedAt), lte(flows.savedAt, receivedAt))
}

export async function updateFlow(id, userId, saved) {
  const [row] = await getDb()
    .update(flows)
    .set(savedChanges(saved, new Date()))
    .where(and(ownedFlow(id, userId), notSavedLater(saved.receivedAt)))
    .returning(FLOW_COLUMNS)

  return row ?? null
}

function setWhenSwitched(column, { enabled, value }) {
  return sql`case when ${flows.enabled} = ${enabled} then ${column} else ${value} end`
}

function enablesFlow(id, userId, checkedGraph) {
  if (!checkedGraph) return ownedFlow(id, userId)

  return and(ownedFlow(id, userId), eq(flows.graph, checkedGraph))
}

export async function setFlowEnabled(id, userId, { enabled, checkedGraph }) {
  const now = new Date()
  const switched = { enabled, value: now }

  const [row] = await getDb()
    .update(flows)
    .set({
      enabled,
      triggerCheckedAt: enabled ? setWhenSwitched(flows.triggerCheckedAt, switched) : null,
      watchedSince: setWhenSwitched(flows.watchedSince, switched),
      updatedAt: now,
    })
    .where(enablesFlow(id, userId, checkedGraph))
    .returning(FLOW_COLUMNS)

  return row ?? null
}

export async function deleteFlow(id, userId) {
  const [row] = await getDb().delete(flows).where(ownedFlow(id, userId)).returning({ id: flows.id })

  return Boolean(row)
}

export async function listEnabledFlows() {
  return getDb().select(CHECKED_FLOW_COLUMNS).from(flows).where(eq(flows.enabled, true)).orderBy(flows.id)
}

export async function findEnabledFlow(id) {
  const [row] = await getDb()
    .select(CHECKED_FLOW_COLUMNS)
    .from(flows)
    .where(and(eq(flows.id, id), eq(flows.enabled, true)))
    .limit(1)

  return row ?? null
}

function unchangedSinceRead(id, readAt) {
  return and(eq(flows.id, id), readAt ? eq(flows.triggerCheckedAt, readAt) : isNull(flows.triggerCheckedAt))
}

export async function setFlowCheckedAt(id, checkedAt, readAt) {
  await getDb().update(flows).set({ triggerCheckedAt: checkedAt }).where(unchangedSinceRead(id, readAt))
}

export async function turnFlowOff(id, readAt) {
  const now = new Date()

  const rows = await getDb()
    .update(flows)
    .set({ enabled: false, triggerCheckedAt: null, watchedSince: now, updatedAt: now })
    .where(unchangedSinceRead(id, readAt))
    .returning({ id: flows.id })

  return rows.length > 0
}

export async function findFlowToRun(id) {
  const [row] = await getDb()
    .select({ ...FLOW_COLUMNS, userId: flows.userId })
    .from(flows)
    .where(eq(flows.id, id))
    .limit(1)

  return row ?? null
}
