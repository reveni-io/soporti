import { and, desc, eq, exists, isNotNull, isNull } from 'drizzle-orm'
import { FLOW_RUN_RUNNING, FLOW_RUN_WAITING } from '../constants.js'
import { getDb } from './index.js'
import { flowAsks, flowRuns, flows } from './schema.js'

const RUNS_PAGE_SIZE = 50

const runColumns = {
  id: flowRuns.id,
  flowId: flowRuns.flowId,
  status: flowRuns.status,
  trigger: flowRuns.trigger,
  steps: flowRuns.steps,
  error: flowRuns.error,
  startedAt: flowRuns.startedAt,
  finishedAt: flowRuns.finishedAt,
}

export async function createFlowRun(flowId, { status, trigger }) {
  const [row] = await getDb().insert(flowRuns).values({ flowId, status, trigger }).returning(runColumns)

  return row
}

export async function finishFlowRun(id, { status, steps, error }) {
  await getDb().update(flowRuns).set({ status, steps, error, finishedAt: new Date() }).where(eq(flowRuns.id, id))
}

export async function listFlowRuns(flowId, userId) {
  return getDb()
    .select(runColumns)
    .from(flowRuns)
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
    .where(and(eq(flowRuns.flowId, flowId), eq(flows.userId, userId)))
    .orderBy(desc(flowRuns.startedAt), desc(flowRuns.id))
    .limit(RUNS_PAGE_SIZE)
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
    .returning(runColumns)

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
  return getDb().select(runColumns).from(flowRuns).where(eq(flowRuns.status, FLOW_RUN_RUNNING)).orderBy(flowRuns.id)
}
