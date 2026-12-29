import { and, desc, eq, gt, isNotNull, isNull, lt, ne, or } from 'drizzle-orm'
import { FLOW_RUN_WAITING, FLOW_WAIT_BLOCK } from '../constants.js'
import { getDb } from './index.js'
import { flowAsks, flowRuns, flows } from './schema.js'

const LATE_ANSWER = { late: true }

const askColumns = {
  id: flowAsks.id,
  runId: flowAsks.runId,
  userId: flowAsks.userId,
  blockId: flowAsks.blockId,
  kind: flowAsks.kind,
  title: flowAsks.title,
  text: flowAsks.text,
  isEditable: flowAsks.isEditable,
  answer: flowAsks.answer,
  expiresAt: flowAsks.expiresAt,
  answeredAt: flowAsks.answeredAt,
  createdAt: flowAsks.createdAt,
}

function selectAsks(extraColumns = {}) {
  return getDb()
    .select({ ...askColumns, flowName: flows.name, ...extraColumns })
    .from(flowAsks)
    .innerJoin(flowRuns, eq(flowRuns.id, flowAsks.runId))
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
}

export async function createFlowAsks(asks) {
  return getDb().insert(flowAsks).values(asks).onConflictDoNothing().returning(askColumns)
}

export async function listOpenFlowAsks(userId) {
  return selectAsks()
    .where(
      and(
        eq(flowAsks.userId, userId),
        ne(flowAsks.kind, FLOW_WAIT_BLOCK),
        isNull(flowAsks.answeredAt),
        eq(flowRuns.status, FLOW_RUN_WAITING),
        eq(flowRuns.isTest, false)
      )
    )
    .orderBy(desc(flowAsks.createdAt), desc(flowAsks.id))
}

export async function findOpenFlowAsk(runId) {
  const [row] = await selectAsks()
    .where(and(eq(flowAsks.runId, runId), isNull(flowAsks.answeredAt)))
    .limit(1)

  return row ?? null
}

export async function getFlowAsk(id, userId) {
  const [row] = await selectAsks({
    flowId: flows.id,
    ownerId: flows.userId,
    graph: flows.graph,
    trigger: flowRuns.trigger,
    steps: flowRuns.steps,
  })
    .where(and(eq(flowAsks.id, id), eq(flowAsks.userId, userId), ne(flowAsks.kind, FLOW_WAIT_BLOCK)))
    .limit(1)

  return row ?? null
}

export function isFlowAskLate(ask, now = new Date()) {
  return Boolean(ask.expiresAt) && ask.expiresAt <= now
}

export async function answerFlowAsk(id, userId, answer) {
  const now = new Date()
  const isOpen = or(isNull(flowAsks.expiresAt), gt(flowAsks.expiresAt, now))
  const [row] = await getDb()
    .update(flowAsks)
    .set({ answer, answeredAt: now })
    .where(and(eq(flowAsks.id, id), eq(flowAsks.userId, userId), isNull(flowAsks.answeredAt), isOpen))
    .returning(askColumns)

  return row ?? null
}

export async function answerLateFlowAsks(now) {
  const rows = await getDb()
    .update(flowAsks)
    .set({ answer: LATE_ANSWER, answeredAt: now })
    .where(and(lt(flowAsks.expiresAt, now), isNull(flowAsks.answeredAt)))
    .returning({ runId: flowAsks.runId })

  return [...new Set(rows.map(row => row.runId))]
}

function withWait(row) {
  return { ...row.answer, waited: row.answeredAt.getTime() - row.createdAt.getTime() }
}

export async function takeFlowAnswers(runId) {
  const rows = await getDb()
    .update(flowAsks)
    .set({ resumedAt: new Date() })
    .where(and(eq(flowAsks.runId, runId), isNotNull(flowAsks.answeredAt), isNull(flowAsks.resumedAt)))
    .returning({
      interruptId: flowAsks.interruptId,
      answer: flowAsks.answer,
      createdAt: flowAsks.createdAt,
      answeredAt: flowAsks.answeredAt,
    })

  return Object.fromEntries(rows.map(row => [row.interruptId, withWait(row)]))
}
