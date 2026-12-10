import { and, desc, eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { botMemories } from './schema.js'

const memoryColumns = { id: botMemories.id, content: botMemories.content, createdAt: botMemories.createdAt }

function ownedMemories({ botId, userId }) {
  return and(eq(botMemories.botId, botId), eq(botMemories.userId, userId))
}

function ownedMemory(id, scope) {
  return and(eq(botMemories.id, id), ownedMemories(scope))
}

function selectOwnedNewestFirst(db, scope) {
  return db
    .select(memoryColumns)
    .from(botMemories)
    .where(ownedMemories(scope))
    .orderBy(desc(botMemories.createdAt), desc(botMemories.id))
}

export async function listBotMemories(scope) {
  return selectOwnedNewestFirst(getDb(), scope)
}

async function isFull(tx, scope, keep) {
  const owned = await selectOwnedNewestFirst(tx, scope)

  return owned.length >= keep
}

export async function saveBotMemory(scope, { content, replaces = null, keep }) {
  return getDb().transaction(async tx => {
    if (replaces === null && (await isFull(tx, scope, keep))) return { full: true }

    if (replaces !== null) {
      const removed = await tx.delete(botMemories).where(ownedMemory(replaces, scope)).returning({ id: botMemories.id })
      if (removed.length === 0) return null
    }

    const [memory] = await tx
      .insert(botMemories)
      .values({ botId: scope.botId, userId: scope.userId, content })
      .returning(memoryColumns)

    return { memory }
  })
}

export async function deleteBotMemory(id, scope) {
  const deleted = await getDb().delete(botMemories).where(ownedMemory(id, scope)).returning({ id: botMemories.id })

  return deleted.length > 0
}

export async function clearBotMemories(scope) {
  await getDb().delete(botMemories).where(ownedMemories(scope))
}
