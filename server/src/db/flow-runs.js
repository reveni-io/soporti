import { and, desc, eq, exists, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import {
  FLOW_RUN_FAILED,
  FLOW_RUN_LEASE_MS,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_WAIT_BLOCK,
} from '../constants.js'
import { insertFlowItemClaim } from './flow-items.js'
import { flowsOfUser } from './flows.js'
import { getDb } from './index.js'
import { flowAsks, flowRuns, flows } from './schema.js'

const RUNS_PAGE_SIZE = 50
const STOPPED_TEST = 'You stopped the test.'
const STOPPED_RUN = 'You stopped the run.'
const TURNED_OFF = 'You turned the flow off while the run waited.'

const LIVE_STATUSES = [FLOW_RUN_RUNNING, FLOW_RUN_WAITING]

const RUN_COLUMNS = {
  id: flowRuns.id,
  flowId: flowRuns.flowId,
  status: flowRuns.status,
  trigger: flowRuns.trigger,
  isTest: flowRuns.isTest,
  steps: flowRuns.steps,
  error: flowRuns.error,
  startedAt: flowRuns.startedAt,
  finishedAt: flowRuns.finishedAt,
  continuedAt: flowRuns.continuedAt,
}

const RESUME_COLUMNS = { ...RUN_COLUMNS, graph: flowRuns.graph }

function graphAsStarted() {
  return sql`coalesce(${flowRuns.graph}, ${flows.graph})`.mapWith(flowRuns.graph)
}

function leaseEnd() {
  return new Date(Date.now() + FLOW_RUN_LEASE_MS)
}

function isLeaseOver() {
  return or(isNull(flowRuns.leasedUntil), lt(flowRuns.leasedUntil, new Date()))
}

export async function createFlowRun(flowId, { status, trigger, graph, isTest = false, start = null }) {
  const values = { flowId, status, trigger, graph, isTest, start, leasedUntil: leaseEnd() }
  const [row] = await getDb().insert(flowRuns).values(values).returning(RUN_COLUMNS)

  return row
}

export async function createItemFlowRun(flowId, itemKey, { trigger, graph }) {
  return getDb().transaction(async tx => {
    const claimed = await insertFlowItemClaim(tx, flowId, itemKey)

    if (claimed.length === 0) return null

    const values = { flowId, status: FLOW_RUN_RUNNING, trigger, graph, isTest: false, leasedUntil: leaseEnd() }
    const [row] = await tx.insert(flowRuns).values(values).returning(RUN_COLUMNS)

    return row
  })
}

function endValues({ status, steps, error }) {
  const ended = { status, error, finishedAt: new Date() }

  return steps === undefined ? ended : { ...ended, steps }
}

function isNotStopped(id) {
  return and(eq(flowRuns.id, id), ne(flowRuns.status, FLOW_RUN_STOPPED))
}

export async function finishFlowRun(id, end) {
  const rows = await getDb()
    .update(flowRuns)
    .set(endValues(end))
    .where(and(eq(flowRuns.id, id), inArray(flowRuns.status, LIVE_STATUSES)))
    .returning({ id: flowRuns.id })

  return rows.length > 0
}

export async function isFlowRunLive(id) {
  const rows = await getDb()
    .select({ id: flowRuns.id })
    .from(flowRuns)
    .where(and(eq(flowRuns.id, id), inArray(flowRuns.status, LIVE_STATUSES)))

  return rows.length > 0
}

function lastRunOfEachFlow(db) {
  const endedStep = sql`(select step ->> 'blockId' from jsonb_array_elements(${flowRuns.steps}) with ordinality as ran(step, n) where step ->> 'stopped' = 'true' or step ->> 'error' is not null order by n desc limit 1)`
  const lastBlockId = sql`coalesce(${endedStep}, ${flowRuns.steps} -> -1 ->> 'blockId')`
  const endedBlockId = sql`case when ${flowRuns.status} = ${FLOW_RUN_FAILED} then ${endedStep} else ${lastBlockId} end`
  const ranBlocks = sql`coalesce(${flowRuns.graph}, ${flows.graph}) -> 'blocks'`
  const blockTitle = sql`(select block ->> 'title' from jsonb_array_elements(${ranBlocks}) as block where block ->> 'id' = ${endedBlockId})`

  return db
    .select({
      id: flowRuns.id,
      status: flowRuns.status,
      error: flowRuns.error,
      blockTitle: blockTitle.as('last_block_title'),
      startedAt: flowRuns.startedAt,
    })
    .from(flowRuns)
    .where(and(eq(flowRuns.flowId, flows.id), eq(flowRuns.isTest, false)))
    .orderBy(desc(flowRuns.startedAt), desc(flowRuns.id))
    .limit(1)
    .as('last_run')
}

function openAskOf(db, { lastRun, userId }) {
  return db
    .select({ id: flowAsks.id, kind: flowAsks.kind })
    .from(flowAsks)
    .where(
      and(
        eq(flowAsks.runId, lastRun.id),
        eq(flowAsks.userId, userId),
        ne(flowAsks.kind, FLOW_WAIT_BLOCK),
        isNull(flowAsks.answeredAt)
      )
    )
    .orderBy(flowAsks.id)
    .limit(1)
    .as('open_ask')
}

export async function listLastFlowRuns(userId) {
  const db = getDb()
  const lastRun = lastRunOfEachFlow(db)
  const openAsk = openAskOf(db, { lastRun, userId })

  const rows = await db
    .select({
      id: lastRun.id,
      flowId: flows.id,
      status: lastRun.status,
      error: lastRun.error,
      blockTitle: lastRun.blockTitle,
      startedAt: lastRun.startedAt,
      askId: openAsk.id,
      askKind: openAsk.kind,
    })
    .from(flows)
    .innerJoinLateral(lastRun, sql`true`)
    .leftJoinLateral(openAsk, sql`true`)
    .where(flowsOfUser(userId))

  return rows
}

async function listWaitingBlocks(runIds) {
  if (runIds.length === 0) return []

  return getDb()
    .select({ runId: flowAsks.runId, blockId: flowAsks.blockId })
    .from(flowAsks)
    .where(and(inArray(flowAsks.runId, runIds), isNull(flowAsks.resumedAt)))
}

export async function listFlowRuns(flowId, userId) {
  const graphIfChanged = sql`nullif(${flowRuns.graph}, ${flows.graph})`.mapWith(flowRuns.graph)
  const rows = await getDb()
    .select({ ...RUN_COLUMNS, graph: graphIfChanged, flowGraph: flows.graph })
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.flowId, flowId), flowsOfUser(userId), eq(flowRuns.isTest, false)))
    .orderBy(desc(flowRuns.startedAt), desc(flowRuns.id))
    .limit(RUNS_PAGE_SIZE)

  const waiting = await listWaitingBlocks(rows.filter(row => row.status === FLOW_RUN_WAITING).map(row => row.id))
  const runs = rows.map(({ flowGraph: _flowGraph, ...run }) => {
    return { ...run, waitingAt: waiting.filter(ask => ask.runId === run.id).map(ask => ask.blockId) }
  })

  return { graph: rows[0]?.flowGraph ?? null, runs }
}

export async function getFlowRun(id, { flowId, userId, isTest }) {
  const [row] = await getDb()
    .select(RESUME_COLUMNS)
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.id, id), eq(flowRuns.flowId, flowId), flowsOfUser(userId), eq(flowRuns.isTest, isTest)))

  return row ?? null
}

function flowOwnedBy(db, userId) {
  return db
    .select({ id: flows.id })
    .from(flows)
    .where(and(eq(flows.id, flowRuns.flowId), flowsOfUser(userId)))
}

export async function markFlowRunContinued(id, { flowId, userId }) {
  const db = getDb()
  const owned = flowOwnedBy(db, userId)

  const [row] = await db
    .update(flowRuns)
    .set({ continuedAt: new Date() })
    .where(
      and(
        eq(flowRuns.id, id),
        eq(flowRuns.flowId, flowId),
        eq(flowRuns.status, FLOW_RUN_FAILED),
        isNull(flowRuns.continuedAt),
        exists(owned)
      )
    )
    .returning({ id: flowRuns.id })

  return Boolean(row)
}

export async function clearFlowRunContinued(id, userId) {
  const db = getDb()
  const owned = flowOwnedBy(db, userId)

  await db
    .update(flowRuns)
    .set({ continuedAt: null })
    .where(and(eq(flowRuns.id, id), exists(owned)))
}

async function stopOwnedRuns(userId, { matching, error }) {
  const db = getDb()
  const owned = flowOwnedBy(db, userId)

  return db
    .update(flowRuns)
    .set({ status: FLOW_RUN_STOPPED, error, finishedAt: new Date() })
    .where(and(...matching, exists(owned)))
    .returning(RUN_COLUMNS)
}

export async function stopLiveFlowTests(flowId, userId) {
  const matching = [eq(flowRuns.flowId, flowId), eq(flowRuns.isTest, true), inArray(flowRuns.status, LIVE_STATUSES)]
  const rows = await stopOwnedRuns(userId, { matching, error: STOPPED_TEST })

  return rows.map(row => row.id)
}

export async function stopWaitingFlowRuns(flowId, userId) {
  const matching = [eq(flowRuns.flowId, flowId), eq(flowRuns.isTest, false), eq(flowRuns.status, FLOW_RUN_WAITING)]
  const rows = await stopOwnedRuns(userId, { matching, error: TURNED_OFF })

  return rows.map(row => row.id)
}

export async function stopFlowRun(id, { flowId, userId }) {
  const matching = [
    eq(flowRuns.id, id),
    eq(flowRuns.flowId, flowId),
    eq(flowRuns.isTest, false),
    inArray(flowRuns.status, LIVE_STATUSES),
  ]
  const [row] = await stopOwnedRuns(userId, { matching, error: STOPPED_RUN })

  return row ?? null
}

export async function waitFlowRun(id, { steps }) {
  const rows = await getDb()
    .update(flowRuns)
    .set({ status: FLOW_RUN_WAITING, steps })
    .where(isNotStopped(id))
    .returning({ id: flowRuns.id })

  return rows.length > 0
}

function unusedAnswersOf(db, runId) {
  return db
    .select({ id: flowAsks.id })
    .from(flowAsks)
    .where(and(eq(flowAsks.runId, runId), isNotNull(flowAsks.answeredAt), isNull(flowAsks.resumedAt)))
}

export async function claimAnsweredFlowRun(id) {
  const db = getDb()

  const [row] = await db
    .update(flowRuns)
    .set({ status: FLOW_RUN_RUNNING, leasedUntil: leaseEnd() })
    .where(and(eq(flowRuns.id, id), eq(flowRuns.status, FLOW_RUN_WAITING), exists(unusedAnswersOf(db, id))))
    .returning(RESUME_COLUMNS)

  return row ?? null
}

export async function releaseFlowRun(id) {
  await getDb()
    .update(flowRuns)
    .set({ status: FLOW_RUN_WAITING })
    .where(and(eq(flowRuns.id, id), eq(flowRuns.status, FLOW_RUN_RUNNING)))
}

export async function listAnsweredFlowRuns() {
  const db = getDb()

  return db
    .select({
      id: flowRuns.id,
      flowId: flowRuns.flowId,
      isTest: flowRuns.isTest,
      graph: graphAsStarted(),
    })
    .from(flowRuns)
    .leftJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.status, FLOW_RUN_WAITING), exists(unusedAnswersOf(db, flowRuns.id))))
    .orderBy(flowRuns.id)
}

export async function listLiveFlowRunIds(flowId, userId) {
  const rows = await getDb()
    .select({ id: flowRuns.id })
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.flowId, flowId), flowsOfUser(userId), inArray(flowRuns.status, LIVE_STATUSES)))

  return rows.map(row => row.id)
}

export async function renewFlowRunLeases(ids) {
  if (ids.length === 0) return

  await getDb()
    .update(flowRuns)
    .set({ leasedUntil: leaseEnd() })
    .where(and(inArray(flowRuns.id, ids), eq(flowRuns.status, FLOW_RUN_RUNNING)))
}

export async function listInterruptedFlowRuns() {
  return getDb()
    .select({ ...RUN_COLUMNS, graph: graphAsStarted(), start: flowRuns.start })
    .from(flowRuns)
    .leftJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.status, FLOW_RUN_RUNNING), isLeaseOver()))
    .orderBy(flowRuns.id)
}

export async function claimInterruptedFlowRun(id) {
  const rows = await getDb()
    .update(flowRuns)
    .set({ leasedUntil: leaseEnd() })
    .where(and(eq(flowRuns.id, id), eq(flowRuns.status, FLOW_RUN_RUNNING), isLeaseOver()))
    .returning({ id: flowRuns.id })

  return rows.length > 0
}
