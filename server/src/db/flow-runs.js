import { and, desc, eq, exists, inArray, isNotNull, isNull, ne } from 'drizzle-orm'
import { FLOW_RUN_RUNNING, FLOW_RUN_STOPPED, FLOW_RUN_WAITING, FLOW_WAIT_BLOCK } from '../constants.js'
import { getDb } from './index.js'
import { flowAsks, flowRuns, flows } from './schema.js'

const RUNS_PAGE_SIZE = 50
const STOPPED_TEST = 'You stopped the test.'

const runColumns = {
  id: flowRuns.id,
  flowId: flowRuns.flowId,
  status: flowRuns.status,
  trigger: flowRuns.trigger,
  isTest: flowRuns.isTest,
  steps: flowRuns.steps,
  error: flowRuns.error,
  startedAt: flowRuns.startedAt,
  finishedAt: flowRuns.finishedAt,
}

const resumeColumns = { ...runColumns, graph: flowRuns.graph }

export async function createFlowRun(flowId, { status, trigger, graph, isTest = false }) {
  const [row] = await getDb().insert(flowRuns).values({ flowId, status, trigger, graph, isTest }).returning(runColumns)

  return row
}

function endValues({ status, steps, error }) {
  const ended = { status, error, finishedAt: new Date() }

  return steps === undefined ? ended : { ...ended, steps }
}

export async function finishFlowRun(id, end) {
  await getDb().update(flowRuns).set(endValues(end)).where(eq(flowRuns.id, id))
}

function toLastRun({ steps, ...run }) {
  return { ...run, blockId: steps?.at(-1)?.blockId ?? null }
}

export async function listLastFlowRuns(userId) {
  const rows = await getDb()
    .selectDistinctOn([flowRuns.flowId], {
      id: flowRuns.id,
      flowId: flowRuns.flowId,
      status: flowRuns.status,
      error: flowRuns.error,
      steps: flowRuns.steps,
      startedAt: flowRuns.startedAt,
      askId: flowAsks.id,
      askKind: flowAsks.kind,
    })
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .leftJoin(
      flowAsks,
      and(
        eq(flowAsks.runId, flowRuns.id),
        eq(flowAsks.userId, userId),
        ne(flowAsks.kind, FLOW_WAIT_BLOCK),
        isNull(flowAsks.answeredAt)
      )
    )
    .where(and(eq(flows.userId, userId), eq(flowRuns.isTest, false)))
    .orderBy(flowRuns.flowId, desc(flowRuns.startedAt), desc(flowRuns.id))

  return rows.map(toLastRun)
}

async function listWaitingBlocks(runIds) {
  if (runIds.length === 0) return []

  return getDb()
    .select({ runId: flowAsks.runId, blockId: flowAsks.blockId })
    .from(flowAsks)
    .where(and(inArray(flowAsks.runId, runIds), isNull(flowAsks.resumedAt)))
}

export async function listFlowRuns(flowId, userId) {
  const runs = await getDb()
    .select(runColumns)
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.flowId, flowId), eq(flows.userId, userId), eq(flowRuns.isTest, false)))
    .orderBy(desc(flowRuns.startedAt), desc(flowRuns.id))
    .limit(RUNS_PAGE_SIZE)
  const waiting = await listWaitingBlocks(runs.filter(run => run.status === FLOW_RUN_WAITING).map(run => run.id))

  return runs.map(run => ({
    ...run,
    waitingAt: waiting.filter(ask => ask.runId === run.id).map(ask => ask.blockId),
  }))
}

export async function getFlowRun(id, { flowId, userId, isTest }) {
  const [row] = await getDb()
    .select(runColumns)
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.id, id), eq(flowRuns.flowId, flowId), eq(flows.userId, userId), eq(flowRuns.isTest, isTest)))

  return row ?? null
}

export async function stopWaitingFlowTests(flowId, userId) {
  const db = getDb()
  const owned = db
    .select({ id: flows.id })
    .from(flows)
    .where(and(eq(flows.id, flowRuns.flowId), eq(flows.userId, userId)))

  const rows = await db
    .update(flowRuns)
    .set({ status: FLOW_RUN_STOPPED, error: STOPPED_TEST, finishedAt: new Date() })
    .where(
      and(eq(flowRuns.flowId, flowId), eq(flowRuns.isTest, true), eq(flowRuns.status, FLOW_RUN_WAITING), exists(owned))
    )
    .returning({ id: flowRuns.id })

  return rows.map(row => row.id)
}

export async function waitFlowRun(id, { steps }) {
  await getDb().update(flowRuns).set({ status: FLOW_RUN_WAITING, steps }).where(eq(flowRuns.id, id))
}

export async function claimAnsweredFlowRun(id) {
  const db = getDb()
  const answered = db
    .select({ id: flowAsks.id })
    .from(flowAsks)
    .where(and(eq(flowAsks.runId, id), isNotNull(flowAsks.answeredAt), isNull(flowAsks.resumedAt)))

  const [row] = await db
    .update(flowRuns)
    .set({ status: FLOW_RUN_RUNNING })
    .where(and(eq(flowRuns.id, id), eq(flowRuns.status, FLOW_RUN_WAITING), exists(answered)))
    .returning(resumeColumns)

  return row ?? null
}

export async function listWaitingFlowRunIds(flowId, userId) {
  const rows = await getDb()
    .select({ id: flowRuns.id })
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.flowId, flowId), eq(flows.userId, userId), eq(flowRuns.status, FLOW_RUN_WAITING)))

  return rows.map(row => row.id)
}

export async function listInterruptedFlowRuns() {
  return getDb().select(resumeColumns).from(flowRuns).where(eq(flowRuns.status, FLOW_RUN_RUNNING)).orderBy(flowRuns.id)
}
