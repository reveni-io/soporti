import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { getDb } from './index.js'
import { flowAsks } from './schema.js'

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

export async function createFlowAsks(asks) {
  return getDb().insert(flowAsks).values(asks).onConflictDoNothing().returning(askColumns)
}

export async function takeFlowAnswers(runId) {
  const rows = await getDb()
    .update(flowAsks)
    .set({ resumedAt: new Date() })
    .where(and(eq(flowAsks.runId, runId), isNotNull(flowAsks.answeredAt), isNull(flowAsks.resumedAt)))
    .returning({ interruptId: flowAsks.interruptId, answer: flowAsks.answer })

  return Object.fromEntries(rows.map(row => [row.interruptId, row.answer]))
}
