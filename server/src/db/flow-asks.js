import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { FLOW_RUN_WAITING, FLOW_WAIT_BLOCK } from '../constants.js'
import { flowsOfUser } from './flows.js'
import { getDb } from './index.js'
import { flowAsks, flowRuns, flows } from './schema.js'

const FLOW_ASK_TOO_LATE = 'Its time ran out, so your answer no longer counts.'
const FLOW_ASK_CLOSED = 'The run ended before anyone answered, so your answer no longer counts.'

const LATE_ANSWER = { late: true }
const CLOSED_ANSWER = { closed: true }

const ASK_COLUMNS = {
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
    .select({ ...ASK_COLUMNS, flowName: flows.name, ...extraColumns })
    .from(flowAsks)
    .innerJoin(flowRuns, eq(flowRuns.id, flowAsks.runId))
    .innerJoin(flows, eq(flows.id, flowRuns.flowId))
}

export async function createFlowAsks(asks) {
  await getDb().insert(flowAsks).values(asks).onConflictDoNothing()
}

export async function listUntoldFlowAsks(runId) {
  return getDb()
    .select(ASK_COLUMNS)
    .from(flowAsks)
    .where(
      and(
        eq(flowAsks.runId, runId),
        isNull(flowAsks.answeredAt),
        isNull(flowAsks.notifiedAt),
        ne(flowAsks.kind, FLOW_WAIT_BLOCK)
      )
    )
}

export async function markFlowAskTold(id) {
  await getDb().update(flowAsks).set({ notifiedAt: new Date() }).where(eq(flowAsks.id, id))
}

function isAnswerable(now) {
  return or(isNull(flowAsks.expiresAt), gt(flowAsks.expiresAt, now))
}

export async function listOpenFlowAsks(userId) {
  return selectAsks()
    .where(
      and(
        eq(flowAsks.userId, userId),
        ne(flowAsks.kind, FLOW_WAIT_BLOCK),
        isNull(flowAsks.answeredAt),
        isAnswerable(new Date()),
        eq(flowRuns.status, FLOW_RUN_WAITING),
        eq(flowRuns.isTest, false)
      )
    )
    .orderBy(desc(flowAsks.createdAt), desc(flowAsks.id))
}

export async function findOpenFlowAsk(runId, ownerId) {
  const [row] = await selectAsks()
    .where(and(eq(flowAsks.runId, runId), flowsOfUser(ownerId), isNull(flowAsks.answeredAt)))
    .orderBy(flowAsks.id)
    .limit(1)

  return row ?? null
}

export async function getFlowAsk(id, userId) {
  const [row] = await selectAsks({
    flowId: flows.id,
    ownerId: flows.userId,
    isTest: flowRuns.isTest,
    graph: sql`coalesce(${flowRuns.graph}, ${flows.graph})`.mapWith(flowRuns.graph),
    trigger: flowRuns.trigger,
    guard: flowAsks.guard,
  })
    .where(and(eq(flowAsks.id, id), eq(flowAsks.userId, userId), ne(flowAsks.kind, FLOW_WAIT_BLOCK)))
    .limit(1)

  return row ?? null
}

function isAnsweredInTime(ask) {
  return Boolean(ask.answeredAt) && ask.answeredAt < ask.expiresAt
}

function isFlowAskLate(ask) {
  if (!ask.expiresAt || isAnsweredInTime(ask)) return false

  return ask.expiresAt <= new Date()
}

export function findAnswerRefusal(ask) {
  if (ask.answer?.closed) return FLOW_ASK_CLOSED
  if (isFlowAskLate(ask)) return FLOW_ASK_TOO_LATE

  return null
}

export async function closeFlowAsks(runId) {
  const now = new Date()

  await getDb()
    .update(flowAsks)
    .set({ answer: CLOSED_ANSWER, answeredAt: now, resumedAt: now })
    .where(and(eq(flowAsks.runId, runId), isNull(flowAsks.answeredAt)))
}

export async function answerFlowAsk(id, userId, answer) {
  const now = new Date()

  const [row] = await getDb()
    .update(flowAsks)
    .set({ answer, answeredAt: now })
    .where(and(eq(flowAsks.id, id), eq(flowAsks.userId, userId), isNull(flowAsks.answeredAt), isAnswerable(now)))
    .returning(ASK_COLUMNS)

  return row ?? null
}

export async function answerLateFlowAsks(now) {
  await getDb()
    .update(flowAsks)
    .set({ answer: LATE_ANSWER, answeredAt: sql`${flowAsks.expiresAt}` })
    .where(and(lt(flowAsks.expiresAt, now), isNull(flowAsks.answeredAt)))
}

function withWait(row) {
  return { ...row.answer, waited: row.answeredAt.getTime() - row.createdAt.getTime() }
}

export async function readFlowAnswers(runId) {
  const rows = await getDb()
    .select({
      interruptId: flowAsks.interruptId,
      answer: flowAsks.answer,
      createdAt: flowAsks.createdAt,
      answeredAt: flowAsks.answeredAt,
    })
    .from(flowAsks)
    .where(and(eq(flowAsks.runId, runId), isNotNull(flowAsks.answeredAt), isNull(flowAsks.resumedAt)))

  return Object.fromEntries(rows.map(row => [row.interruptId, withWait(row)]))
}

export async function markFlowAnswersUsed(runId, interruptIds) {
  await getDb()
    .update(flowAsks)
    .set({ resumedAt: new Date() })
    .where(and(eq(flowAsks.runId, runId), inArray(flowAsks.interruptId, interruptIds), isNull(flowAsks.resumedAt)))
}
