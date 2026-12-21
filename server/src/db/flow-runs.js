import { and, desc, eq } from 'drizzle-orm'
import { FLOW_RUN_FAILED, FLOW_RUN_RUNNING } from '../constants.js'
import { getDb } from './index.js'
import { flowRuns, flows } from './schema.js'

const RUNS_PAGE_SIZE = 50
const INTERRUPTED_ERROR = 'The server restarted while this run was going.'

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

export async function failInterruptedFlowRuns() {
  const rows = await getDb()
    .update(flowRuns)
    .set({ status: FLOW_RUN_FAILED, error: INTERRUPTED_ERROR, finishedAt: new Date() })
    .where(eq(flowRuns.status, FLOW_RUN_RUNNING))
    .returning({ id: flowRuns.id })

  return rows.length
}
