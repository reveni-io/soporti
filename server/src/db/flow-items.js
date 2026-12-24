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
