import { randomUUID } from 'node:crypto'
import { eq, and, or, desc, gte, lt, ilike, inArray, isNotNull, sql } from 'drizzle-orm'
import { getDb } from '../db/index.js'
import { conversations, conversationMessages } from '../db/schema.js'
import { nonBotConversations, ownedWebConversation, ownedWebConversations } from '../db/conversations.js'
import { toRenderMessage } from '../db/conversation-render.js'
import { buildExcerpt, buildSnippet, toContainsPattern } from './conversation-search.js'
import { PostgresSession } from './postgres-session.js'
import { replaysReasoning, usesContinuationToken, wrapSession } from '../llm/model.js'
import { BOT_HISTORY_MAX_CHARS, LLM_CHANNEL_BOTS, LLM_CHANNEL_CHAT, SCHEDULE_RUNS_LIMIT } from '../constants.js'

const RETENTION_MS = 14 * 24 * 60 * 60 * 1000
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000
const TITLE_MAX_LENGTH = 120
const SEARCHABLE_ROLES = ['user', 'assistant']
const TEXT_PART = sql.identifier('part')

export class ConversationStore {
  constructor(db = getDb()) {
    this.db = db
    this._cleanupInterval = setInterval(() => {
      this.cleanupExpired().catch(err => console.error('[conversations] cleanup failed:', err.message))
    }, CLEANUP_INTERVAL_MS)
    this._cleanupInterval.unref()
  }

  async buildSession(conversationId, channel, { maxReplayChars = null } = {}) {
    const session = new PostgresSession(conversationId, this.db, {
      maxReplayChars,
      replaysReasoning: await replaysReasoning({ channel }),
    })

    return wrapSession(session, { channel })
  }

  async buildBotSession(conversationId) {
    return this.buildSession(conversationId, LLM_CHANNEL_BOTS, { maxReplayChars: BOT_HISTORY_MAX_CHARS })
  }

  async carriedResponseId(storedId, channel) {
    if (!storedId) return undefined
    return (await usesContinuationToken({ channel })) ? storedId : undefined
  }

  async resolveWeb(sessionId, userId, { channel = LLM_CHANNEL_CHAT } = {}) {
    let conversationId = sessionId

    if (conversationId) {
      const [existing] = await this.db
        .select({
          id: conversations.id,
          userId: conversations.userId,
          lastResponseId: conversations.lastResponseId,
        })
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1)

      if (existing) {
        if (existing.userId !== null && existing.userId !== userId) {
          conversationId = randomUUID()
        } else {
          return {
            conversationId,
            session: await this.buildSession(conversationId, channel),
            previousResponseId: await this.carriedResponseId(existing.lastResponseId, channel),
            isNewConversation: false,
          }
        }
      }
    } else {
      conversationId = randomUUID()
    }

    await this.db
      .insert(conversations)
      .values({ id: conversationId, source: 'web', userId: userId ?? null })
      .onConflictDoNothing({ target: conversations.id })

    return {
      conversationId,
      session: await this.buildSession(conversationId, channel),
      previousResponseId: undefined,
      isNewConversation: true,
    }
  }

  async resolveExistingWeb(conversationId, userId, { channel = LLM_CHANNEL_CHAT } = {}) {
    const [existing] = await this.db
      .select({ id: conversations.id, lastResponseId: conversations.lastResponseId })
      .from(conversations)
      .where(ownedWebConversation(conversationId, userId))
      .limit(1)

    if (!existing) return null

    return {
      conversationId: existing.id,
      session: await this.buildSession(existing.id, channel),
      previousResponseId: await this.carriedResponseId(existing.lastResponseId, channel),
      isNewConversation: false,
    }
  }

  async _resumeBotConversation(row) {
    return {
      conversationId: row.id,
      session: await this.buildBotSession(row.id),
      previousResponseId: await this.carriedResponseId(row.lastResponseId, LLM_CHANNEL_BOTS),
      isNewConversation: false,
    }
  }

  async _findBot(botId, userId) {
    const [row] = await this.db
      .select({ id: conversations.id, lastResponseId: conversations.lastResponseId })
      .from(conversations)
      .where(and(eq(conversations.botId, botId), eq(conversations.userId, userId)))
      .limit(1)
    return row ?? null
  }

  async resolveBot(botId, userId) {
    const existing = await this._findBot(botId, userId)
    if (existing) return this._resumeBotConversation(existing)

    await this.db
      .insert(conversations)
      .values({ id: randomUUID(), source: 'web', userId, botId })
      .onConflictDoNothing({ target: conversations.botId })

    return this._resumeBotConversation(await this._findBot(botId, userId))
  }

  async createScheduled(userId, scheduleId) {
    const conversationId = randomUUID()

    await this.db.insert(conversations).values({ id: conversationId, source: 'web', userId, scheduleId })

    return { conversationId, session: await this.buildSession(conversationId, LLM_CHANNEL_BOTS) }
  }

  async resolveSlack(channelId, threadTs, userId) {
    const existing = await this._findSlack(channelId, threadTs)
    if (existing) {
      return {
        conversationId: existing.id,
        session: await this.buildSession(existing.id, LLM_CHANNEL_CHAT),
        previousResponseId: await this.carriedResponseId(existing.lastResponseId, LLM_CHANNEL_CHAT),
        isNewConversation: false,
      }
    }

    await this.db
      .insert(conversations)
      .values({
        id: randomUUID(),
        source: 'slack',
        userId: userId ?? null,
        slackChannelId: channelId,
        slackThreadTs: threadTs,
      })
      .onConflictDoNothing({ target: [conversations.slackChannelId, conversations.slackThreadTs] })

    const row = await this._findSlack(channelId, threadTs)
    const conversationId = row.id
    return {
      conversationId,
      session: await this.buildSession(conversationId, LLM_CHANNEL_CHAT),
      previousResponseId: await this.carriedResponseId(row.lastResponseId, LLM_CHANNEL_CHAT),
      isNewConversation: true,
    }
  }

  async _findSlack(channelId, threadTs) {
    const [row] = await this.db
      .select({ id: conversations.id, lastResponseId: conversations.lastResponseId })
      .from(conversations)
      .where(and(eq(conversations.slackChannelId, channelId), eq(conversations.slackThreadTs, threadTs)))
      .limit(1)
    return row ?? null
  }

  async countTurns(conversationId) {
    const userMessages = await this.db
      .select({ id: conversationMessages.id })
      .from(conversationMessages)
      .where(and(eq(conversationMessages.conversationId, conversationId), eq(conversationMessages.role, 'user')))

    return userMessages.length
  }

  async saveTurn(conversationId, { lastResponseId, uiMessages = [], session, unpersistedItems, channel = null } = {}) {
    const set = { updatedAt: new Date() }
    if (lastResponseId !== undefined) {
      set.lastResponseId = (await usesContinuationToken({ channel })) ? (lastResponseId ?? null) : null
    }

    const firstUser = uiMessages.find(m => m.role === 'user')
    if (firstUser) {
      const title = deriveTitle(firstUser)
      if (title) set.title = sql`coalesce(${conversations.title}, ${title})`
    }

    await this.db.update(conversations).set(set).where(eq(conversations.id, conversationId))

    if (uiMessages.length > 0) {
      await this.db.insert(conversationMessages).values(
        uiMessages.map(m => ({
          conversationId,
          role: m.role,
          parts: m.parts ?? [],
        }))
      )
    }

    if (!session || !unpersistedItems?.length) return

    await session.addItems(unpersistedItems)
  }

  async listWeb(userId) {
    const cutoff = new Date(Date.now() - RETENTION_MS)
    return this.db
      .select({
        id: conversations.id,
        title: conversations.title,
        scheduleId: conversations.scheduleId,
        updatedAt: conversations.updatedAt,
        createdAt: conversations.createdAt,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.userId, userId),
          eq(conversations.source, 'web'),
          nonBotConversations(),
          gte(conversations.updatedAt, cutoff)
        )
      )
      .orderBy(desc(conversations.updatedAt))
  }

  async searchWeb(userId, query) {
    const cutoff = new Date(Date.now() - RETENTION_MS)
    const pattern = toContainsPattern(query)
    const firstMatch = this._firstMatchingText(pattern)

    const rows = await this.db
      .select({
        id: conversations.id,
        title: conversations.title,
        scheduleId: conversations.scheduleId,
        updatedAt: conversations.updatedAt,
        createdAt: conversations.createdAt,
        matchedText: firstMatch.text,
      })
      .from(conversations)
      .leftJoinLateral(firstMatch, sql`true`)
      .where(
        and(
          ownedWebConversations(userId),
          nonBotConversations(),
          gte(conversations.updatedAt, cutoff),
          or(ilike(conversations.title, pattern), isNotNull(firstMatch.text))
        )
      )
      .orderBy(desc(conversations.updatedAt))

    return rows.map(({ matchedText, ...conversation }) => {
      if (!matchedText) return conversation
      return { ...conversation, snippet: buildSnippet(matchedText, query) }
    })
  }

  _firstMatchingText(pattern) {
    return this.db
      .select({ text: sql`${TEXT_PART}->>'content'`.as('matched_text') })
      .from(sql`${conversationMessages} cross join jsonb_array_elements(${conversationMessages.parts}) as ${TEXT_PART}`)
      .where(
        and(
          eq(conversationMessages.conversationId, conversations.id),
          inArray(conversationMessages.role, SEARCHABLE_ROLES),
          sql`${TEXT_PART}->>'type' = 'text'`,
          sql`${TEXT_PART}->>'content' ilike ${pattern}`
        )
      )
      .orderBy(conversationMessages.createdAt, conversationMessages.id)
      .limit(1)
      .as('first_match')
  }

  async listScheduleRuns(scheduleId, userId) {
    const runs = await this.db
      .select({ id: conversations.id, title: conversations.title, createdAt: conversations.createdAt })
      .from(conversations)
      .where(and(ownedWebConversations(userId), eq(conversations.scheduleId, scheduleId)))
      .orderBy(desc(conversations.createdAt))
      .limit(SCHEDULE_RUNS_LIMIT)

    if (runs.length === 0) return []

    const excerpts = await this._firstAnswerExcerpts(runs.map(run => run.id))

    return runs.map(run => ({ ...run, excerpt: excerpts.get(run.id) ?? null }))
  }

  async _firstAnswerExcerpts(conversationIds) {
    const answers = await this.db
      .select({ conversationId: conversationMessages.conversationId, parts: conversationMessages.parts })
      .from(conversationMessages)
      .where(
        and(inArray(conversationMessages.conversationId, conversationIds), eq(conversationMessages.role, 'assistant'))
      )
      .orderBy(conversationMessages.createdAt, conversationMessages.id)

    const excerpts = new Map()
    for (const answer of answers) {
      if (!excerpts.has(answer.conversationId)) excerpts.set(answer.conversationId, buildExcerpt(answer.parts))
    }
    return excerpts
  }

  async getWebMessages(conversationId, userId) {
    const [conversation] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(ownedWebConversation(conversationId, userId))
      .limit(1)

    if (!conversation) return null

    return this._loadMessages(conversationId)
  }

  async getScheduleRunMessages(conversationId, { scheduleId, userId }) {
    const [conversation] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(ownedWebConversation(conversationId, userId), eq(conversations.scheduleId, scheduleId)))
      .limit(1)

    if (!conversation) return null

    const messages = await this._loadMessages(conversationId)
    const answerIndex = messages.findIndex(message => message.role === 'assistant')

    return answerIndex === -1 ? messages : messages.slice(0, answerIndex + 1)
  }

  async getBotMessages(botId, userId) {
    const conversation = await this._findBot(botId, userId)
    if (!conversation) return []

    return this._loadMessages(conversation.id)
  }

  async _loadMessages(conversationId) {
    const rows = await this.db
      .select({ role: conversationMessages.role, parts: conversationMessages.parts })
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId))
      .orderBy(conversationMessages.createdAt, conversationMessages.id)

    return rows.map(toRenderMessage)
  }

  async getInvokedSkillIds(conversationId) {
    const rows = await this.db
      .select({ parts: conversationMessages.parts })
      .from(conversationMessages)
      .where(and(eq(conversationMessages.conversationId, conversationId), eq(conversationMessages.role, 'user')))

    const ids = new Set()
    for (const row of rows) {
      for (const part of row.parts || []) {
        if (part.type === 'skill' && Number.isInteger(part.skillId)) ids.add(part.skillId)
      }
    }
    return [...ids]
  }

  async deleteWeb(conversationId, userId) {
    const deleted = await this.db
      .delete(conversations)
      .where(ownedWebConversation(conversationId, userId))
      .returning({ id: conversations.id })
    return deleted.length > 0
  }

  async cleanupExpired() {
    const cutoff = new Date(Date.now() - RETENTION_MS)
    const deleted = await this.db
      .delete(conversations)
      .where(and(lt(conversations.updatedAt, cutoff), nonBotConversations()))
      .returning({ id: conversations.id })
    if (deleted.length > 0) {
      console.log(`[conversations] cleanup: removed ${deleted.length} expired`)
    }
    return deleted.length
  }

  destroy() {
    clearInterval(this._cleanupInterval)
  }
}

function deriveTitle(message) {
  const text = (message.parts || [])
    .filter(p => p.type === 'text' && p.content)
    .map(p => p.content)
    .join(' ')
    .trim()
  if (!text) return null
  return text.slice(0, TITLE_MAX_LENGTH)
}
