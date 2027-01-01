import { and, eq, isNull, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { flows } from './schema.js'

const FLOW_COLUMNS = {
  id: flows.id,
  name: flows.name,
  enabled: flows.enabled,
  graph: flows.graph,
  updatedAt: flows.updatedAt,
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

export async function countFlows(userId) {
  const [row] = await getDb()
    .select({ total: sql`count(*)::int` })
    .from(flows)
    .where(flowsOfUser(userId))

  return row?.total ?? 0
}

export async function getFlow(id, userId) {
  const [row] = await getDb().select(FLOW_COLUMNS).from(flows).where(ownedFlow(id, userId)).limit(1)

  return row ?? null
}

export async function createFlow(userId, { name, graph }) {
  const [row] = await getDb().insert(flows).values({ userId, name, graph }).returning(FLOW_COLUMNS)

  return row
}

function savedChanges({ name, graph, isReady, restartsTrigger }, now) {
  const changes = isReady ? { name, graph, updatedAt: now } : { name, graph, enabled: false, updatedAt: now }

  return restartsTrigger ? { ...changes, triggerCheckedAt: now, watchedSince: now } : changes
}

export async function updateFlow(id, userId, saved) {
  const [row] = await getDb()
    .update(flows)
    .set(savedChanges(saved, new Date()))
    .where(ownedFlow(id, userId))
    .returning(FLOW_COLUMNS)

  return row ?? null
}

function setWhenSwitched(column, { enabled, value }) {
  return sql`case when ${flows.enabled} = ${enabled} then ${column} else ${value} end`
}

export async function setFlowEnabled(id, userId, enabled) {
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
    .where(ownedFlow(id, userId))
    .returning(FLOW_COLUMNS)

  return row ?? null
}

export async function deleteFlow(id, userId) {
  const [row] = await getDb().delete(flows).where(ownedFlow(id, userId)).returning({ id: flows.id })

  return Boolean(row)
}

export async function listEnabledFlows() {
  return getDb()
    .select({
      id: flows.id,
      userId: flows.userId,
      name: flows.name,
      graph: flows.graph,
      triggerCheckedAt: flows.triggerCheckedAt,
      watchedSince: flows.watchedSince,
    })
    .from(flows)
    .where(eq(flows.enabled, true))
    .orderBy(flows.id)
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
