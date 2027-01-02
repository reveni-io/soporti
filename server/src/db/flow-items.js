import { and, eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { flowItems } from './schema.js'

export function insertFlowItemClaim(db, flowId, itemKey) {
  return db.insert(flowItems).values({ flowId, itemKey }).onConflictDoNothing().returning({ id: flowItems.id })
}

export async function claimFlowItem(flowId, itemKey) {
  const rows = await insertFlowItemClaim(getDb(), flowId, itemKey)

  return rows.length > 0
}

export async function isFlowItemClaimed(flowId, itemKey) {
  const rows = await getDb()
    .select({ id: flowItems.id })
    .from(flowItems)
    .where(and(eq(flowItems.flowId, flowId), eq(flowItems.itemKey, itemKey)))
    .limit(1)

  return rows.length > 0
}
