import { getDb } from './index.js'
import { impersonations } from './schema.js'

export async function recordImpersonation({ adminId, userId }) {
  await getDb().insert(impersonations).values({ adminId, userId })
}
