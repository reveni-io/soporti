import { and, eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { flowItems } from './schema.js'

export async function claimFlowItem(flowId, itemKey) {
  const rows = await getDb()
    .insert(flowItems)
    .values({ flowId, itemKey })
    .onConflictDoNothing()
    .returning({ id: flowItems.id })

  return rows.length > 0
}

export async function releaseFlowItem(flowId, itemKey) {
  await getDb()
    .delete(flowItems)
    .where(and(eq(flowItems.flowId, flowId), eq(flowItems.itemKey, itemKey)))
}
