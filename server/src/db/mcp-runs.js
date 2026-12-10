import { and, eq, lt } from 'drizzle-orm'
import { MCP_JOB_RUNNING } from '../constants.js'
import { getDb } from './index.js'
import { mcpRuns } from './schema.js'

export async function createMcpRun({ id, owner }) {
  await getDb().insert(mcpRuns).values({ id, owner, status: MCP_JOB_RUNNING })
}

export async function settleMcpRun(id, { status, answer = null }) {
  await getDb().update(mcpRuns).set({ status, answer, settledAt: new Date() }).where(eq(mcpRuns.id, id))
}

export async function getMcpRun(id, owner) {
  const [row] = await getDb()
    .select({
      status: mcpRuns.status,
      answer: mcpRuns.answer,
      createdAt: mcpRuns.createdAt,
      settledAt: mcpRuns.settledAt,
    })
    .from(mcpRuns)
    .where(and(eq(mcpRuns.id, id), eq(mcpRuns.owner, owner)))
    .limit(1)

  return row ?? null
}

export async function deleteMcpRunsCreatedBefore(cutoff) {
  await getDb().delete(mcpRuns).where(lt(mcpRuns.createdAt, cutoff))
}
