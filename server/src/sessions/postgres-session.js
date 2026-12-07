import { eq, and, asc, desc, sql } from 'drizzle-orm'
import { getDb } from '../db/index.js'
import { conversationItems } from '../db/schema.js'
import { keepRecentTurns } from './replay-window.js'

const WITHOUT_REASONING = sql`${conversationItems.item}->>'type' is distinct from 'reasoning'`
const ID_STRIPPED_TYPES = new Set(['function_call', 'function_call_result', 'reasoning'])

function toReplayableItem(item) {
  if (!item || typeof item !== 'object') return item
  if (item.type === 'message' && item.role === 'assistant' && ('id' in item || 'providerData' in item)) {
    const { id: _id, providerData: _providerData, ...rest } = item
    return rest
  }
  if (ID_STRIPPED_TYPES.has(item.type) && 'id' in item) {
    const { id: _id, ...rest } = item
    return rest
  }
  return item
}

function hasReplayableContent(item) {
  if (item?.type !== 'reasoning') return true

  return typeof item.content?.[0]?.text === 'string'
}

function toReplayableItems(rows) {
  return rows.map(row => toReplayableItem(row.item)).filter(hasReplayableContent)
}

export class PostgresSession {
  constructor(conversationId, db = getDb(), { maxReplayChars = null, replaysReasoning = false } = {}) {
    this.conversationId = conversationId
    this.db = db
    this.maxReplayChars = maxReplayChars
    this.replaysReasoning = replaysReasoning
  }

  async getSessionId() {
    return this.conversationId
  }

  async getItems(limit) {
    const ofConversation = eq(conversationItems.conversationId, this.conversationId)
    const replayable = this.replaysReasoning ? ofConversation : and(ofConversation, WITHOUT_REASONING)

    if (limit !== undefined && limit !== null) {
      const rows = await this.db
        .select({ item: conversationItems.item })
        .from(conversationItems)
        .where(replayable)
        .orderBy(desc(conversationItems.seq))
        .limit(limit)
      return toReplayableItems(rows).reverse()
    }

    const rows = await this.db
      .select({ item: conversationItems.item })
      .from(conversationItems)
      .where(replayable)
      .orderBy(asc(conversationItems.seq))
    const items = toReplayableItems(rows)

    return this.maxReplayChars ? keepRecentTurns(items, this.maxReplayChars) : items
  }

  async addItems(items) {
    if (!items || items.length === 0) return

    const [last] = await this.db
      .select({ seq: conversationItems.seq })
      .from(conversationItems)
      .where(eq(conversationItems.conversationId, this.conversationId))
      .orderBy(desc(conversationItems.seq))
      .limit(1)

    let seq = last ? last.seq : 0
    const rows = items.map(item => ({
      conversationId: this.conversationId,
      seq: ++seq,
      item,
    }))
    await this.db.insert(conversationItems).values(rows)
  }

  async popItem() {
    const [last] = await this.db
      .select({ id: conversationItems.id, item: conversationItems.item })
      .from(conversationItems)
      .where(eq(conversationItems.conversationId, this.conversationId))
      .orderBy(desc(conversationItems.seq))
      .limit(1)

    if (!last) return undefined

    await this.db.delete(conversationItems).where(eq(conversationItems.id, last.id))
    return last.item
  }

  async clearSession() {
    await this.db.delete(conversationItems).where(eq(conversationItems.conversationId, this.conversationId))
  }
}
