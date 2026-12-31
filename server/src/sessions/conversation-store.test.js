import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('drizzle-orm', () => {
  function sql(strings, ...values) {
    return { __sql: true, values, as: alias => ({ __sql: true, alias, values }) }
  }
  sql.identifier = name => ({ identifier: name })

  return {
    eq: (col, val) => ({ op: 'eq', col, val }),
    and: (...preds) => ({ op: 'and', preds }),
    or: (...preds) => ({ op: 'or', preds }),
    ilike: (col, val) => ({ op: 'ilike', col, val }),
    inArray: (col, vals) => ({ op: 'inArray', col, vals }),
    isNotNull: col => ({ op: 'isNotNull', col }),
    isNull: col => ({ op: 'isNull', col }),
    desc: col => ({ dir: 'desc', col }),
    gte: (col, val) => ({ op: 'gte', col, val }),
    lt: (col, val) => ({ op: 'lt', col, val }),
    sql,
  }
})

vi.mock('./postgres-session.js', () => ({
  PostgresSession: class {
    constructor(conversationId, _db, options = {}) {
      this.conversationId = conversationId
      this.options = options
    }
  },
}))

vi.mock('../db/index.js', () => ({ getDb: vi.fn(() => null) }))

vi.mock('../llm/model.js', () => ({
  replaysReasoning: vi.fn(async ({ channel }) => channel === 'bots'),
  usesContinuationToken: vi.fn(async () => true),
  wrapSession: vi.fn(async session => ({ wrapped: true, underlyingSession: session })),
}))

import { conversations, conversationMessages } from '../db/schema.js'
import { usesContinuationToken, wrapSession } from '../llm/model.js'
import { ConversationStore } from './conversation-store.js'
import { BOT_HISTORY_MAX_CHARS } from '../constants.js'

const COL_FIELD = new Map([
  [conversations.id, 'id'],
  [conversations.source, 'source'],
  [conversations.userId, 'userId'],
  [conversations.scheduleId, 'scheduleId'],
  [conversations.botId, 'botId'],
  [conversations.slackChannelId, 'slackChannelId'],
  [conversations.slackThreadTs, 'slackThreadTs'],
  [conversations.lastResponseId, 'lastResponseId'],
  [conversations.title, 'title'],
  [conversations.createdAt, 'createdAt'],
  [conversations.updatedAt, 'updatedAt'],
  [conversationMessages.id, 'id'],
  [conversationMessages.conversationId, 'conversationId'],
  [conversationMessages.role, 'role'],
  [conversationMessages.parts, 'parts'],
  [conversationMessages.createdAt, 'createdAt'],
])

function field(col) {
  return COL_FIELD.get(col)
}

function match(row, pred) {
  if (!pred) return true
  if (pred.op === 'and') return pred.preds.every(p => match(row, p))
  const v = row[field(pred.col)]
  if (pred.op === 'eq') return v === pred.val
  if (pred.op === 'gte') return v >= pred.val
  if (pred.op === 'lt') return v < pred.val
  if (pred.op === 'isNull') return v == null
  if (pred.op === 'inArray') return pred.vals.includes(v)
  return true
}

function project(row, projection) {
  const out = {}
  for (const [alias, col] of Object.entries(projection)) {
    out[alias] = row[field(col)]
  }
  return out
}

function makeFakeDb() {
  const tables = new Map([
    [conversations, []],
    [conversationMessages, []],
  ])
  let nextId = 1

  function rowsFor(table) {
    return tables.get(table)
  }

  function makeSelect(projection) {
    const state = {}
    const q = {
      from: t => {
        state.table = t
        return q
      },
      where: p => {
        state.pred = p
        return q
      },
      orderBy: (...cols) => {
        state.order = cols
        return q
      },
      limit: n => {
        state.limit = n
        return q
      },
      then: (resolve, reject) => {
        let result = rowsFor(state.table).filter(r => match(r, state.pred))
        if (state.order && state.order.length) {
          const first = state.order[0]
          if (first.dir === 'desc') {
            result = [...result].sort((a, b) => b[field(first.col)] - a[field(first.col)])
          } else {
            result = [...result].sort((a, b) => {
              const fa = field(first.col)
              return a[fa] > b[fa] ? 1 : a[fa] < b[fa] ? -1 : 0
            })
          }
        }
        if (state.limit != null) result = result.slice(0, state.limit)
        return Promise.resolve(result.map(r => project(r, projection))).then(resolve, reject)
      },
    }
    return q
  }

  return {
    _tables: tables,
    select: projection => makeSelect(projection),
    insert: table => ({
      values: vals => {
        const arr = Array.isArray(vals) ? vals : [vals]
        const insertAll = conflictTarget => {
          for (const v of arr) {
            if (conflictTarget) {
              const cols = Array.isArray(conflictTarget) ? conflictTarget : [conflictTarget]
              const fields = cols.map(c => field(c))
              const conflict = rowsFor(table).some(r => fields.every(f => r[f] === v[f]))
              if (conflict) continue
            }
            rowsFor(table).push({
              id: v.id ?? nextId++,
              createdAt: new Date(),
              updatedAt: new Date(),
              title: null,
              lastResponseId: null,
              slackChannelId: null,
              slackThreadTs: null,
              userId: null,
              ...v,
            })
          }
        }
        return {
          onConflictDoNothing: opts => {
            insertAll(opts?.target ?? null)
            return Promise.resolve()
          },
          then: (resolve, reject) => {
            insertAll(null)
            return Promise.resolve().then(resolve, reject)
          },
        }
      },
    }),
    update: table => ({
      set: changes => ({
        where: pred => {
          for (const row of rowsFor(table)) {
            if (!match(row, pred)) continue
            for (const [k, val] of Object.entries(changes)) {
              if (val && val.__sql) {
                row[k] = row[k] != null ? row[k] : val.values[1]
              } else {
                row[k] = val
              }
            }
          }
          return Promise.resolve()
        },
      }),
    }),
    delete: table => ({
      where: pred => ({
        returning: projection => {
          const remaining = []
          const deleted = []
          for (const row of rowsFor(table)) {
            if (match(row, pred)) deleted.push(project(row, projection))
            else remaining.push(row)
          }
          tables.set(table, remaining)
          return Promise.resolve(deleted)
        },
      }),
    }),
  }
}

function makeSearchDb(rows) {
  const queries = []

  function select(projection) {
    const query = { projection }
    queries.push(query)
    const chain = {
      from: source => {
        query.from = source
        return chain
      },
      leftJoinLateral: subquery => {
        query.lateral = subquery
        return chain
      },
      where: pred => {
        query.where = pred
        return chain
      },
      orderBy: (...cols) => {
        query.orderBy = cols
        return chain
      },
      limit: n => {
        query.limit = n
        return chain
      },
      as: alias => ({ alias, text: projection.text }),
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    }
    return chain
  }

  return { queries, select }
}

describe('ConversationStore', () => {
  let db
  let store

  beforeEach(() => {
    db = makeFakeDb()
    store = new ConversationStore(db)
    usesContinuationToken.mockReset().mockResolvedValue(true)
    wrapSession.mockReset().mockImplementation(async session => ({ wrapped: true, underlyingSession: session }))
  })

  it('resolveWeb creates a new conversation when no id is given', async () => {
    const { conversationId, session, previousResponseId, isNewConversation } = await store.resolveWeb(null, 5)
    expect(conversationId).toBeTruthy()
    expect(session.underlyingSession.conversationId).toBe(conversationId)
    expect(previousResponseId).toBeUndefined()
    expect(isNewConversation).toBe(true)

    const [row] = db._tables.get(conversations)
    expect(row).toMatchObject({ id: conversationId, source: 'web', userId: 5 })
  })

  it('resolveWeb reuses an existing conversation and returns its previousResponseId', async () => {
    db._tables.get(conversations).push({
      id: 'sess-1',
      source: 'web',
      userId: 5,
      lastResponseId: 'resp_42',
    })

    const result = await store.resolveWeb('sess-1', 5)
    expect(result.conversationId).toBe('sess-1')
    expect(result.previousResponseId).toBe('resp_42')
    expect(result.isNewConversation).toBe(false)
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveWeb withholds a stored token from a provider that does not round-trip one', async () => {
    usesContinuationToken.mockResolvedValue(false)
    db._tables.get(conversations).push({
      id: 'sess-1',
      source: 'web',
      userId: 5,
      lastResponseId: 'resp_42',
    })

    const result = await store.resolveWeb('sess-1', 5)

    expect(result.conversationId).toBe('sess-1')
    expect(result.previousResponseId).toBeUndefined()
    expect(db._tables.get(conversations)[0].lastResponseId).toBe('resp_42')
  })

  it('resolves a web conversation on the chat channel unless told otherwise', async () => {
    await store.resolveWeb(null, 5)
    await store.resolveWeb(null, 5, { channel: 'mcp' })

    expect(wrapSession.mock.calls.map(([, options]) => options)).toEqual([{ channel: 'chat' }, { channel: 'mcp' }])
  })

  it('wraps a bot conversation for the bots channel', async () => {
    await store.resolveBot(4, 5)

    expect(wrapSession).toHaveBeenCalledWith(expect.anything(), { channel: 'bots' })
  })

  it('buildSession lets the active provider decide how to wrap the postgres session', async () => {
    const bare = { id: 'bare-session' }
    wrapSession.mockResolvedValue(bare)

    const { session } = await store.resolveWeb(null, 5)

    expect(session).toBe(bare)
    expect(wrapSession).toHaveBeenCalledTimes(1)
    expect(wrapSession.mock.calls[0][0].conversationId).toBeTruthy()
  })

  it('resolveWeb mints a new id when the id is owned by another user', async () => {
    db._tables.get(conversations).push({ id: 'sess-1', source: 'web', userId: 99 })

    const result = await store.resolveWeb('sess-1', 5)
    expect(result.conversationId).not.toBe('sess-1')
    expect(result.isNewConversation).toBe(true)
    expect(db._tables.get(conversations).find(c => c.id === result.conversationId).userId).toBe(5)
  })

  it('resolveWeb recreates a purged conversation with the same id', async () => {
    const result = await store.resolveWeb('11111111-1111-4111-8111-111111111111', 5)
    expect(result.conversationId).toBe('11111111-1111-4111-8111-111111111111')
    expect(result.previousResponseId).toBeUndefined()
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveExistingWeb resolves a conversation the user owns without creating anything', async () => {
    db._tables.get(conversations).push({ id: 'sess-1', source: 'web', userId: 5, lastResponseId: 'resp_42' })

    const result = await store.resolveExistingWeb('sess-1', 5)

    expect(result.conversationId).toBe('sess-1')
    expect(result.previousResponseId).toBe('resp_42')
    expect(result.isNewConversation).toBe(false)
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveExistingWeb returns nothing for a conversation that does not exist', async () => {
    const result = await store.resolveExistingWeb('11111111-1111-4111-8111-111111111111', 5)

    expect(result).toBeNull()
    expect(db._tables.get(conversations)).toHaveLength(0)
  })

  it('resolveExistingWeb returns nothing for a conversation owned by another user', async () => {
    db._tables.get(conversations).push({ id: 'sess-1', source: 'web', userId: 99 })

    const result = await store.resolveExistingWeb('sess-1', 5)

    expect(result).toBeNull()
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveSlack creates and then reuses the conversation for a thread', async () => {
    const first = await store.resolveSlack('C1', '123.45', 7)
    expect(first.conversationId).toBeTruthy()
    expect(first.isNewConversation).toBe(true)
    expect(db._tables.get(conversations)).toHaveLength(1)

    db._tables.get(conversations)[0].lastResponseId = 'resp_slack'

    const second = await store.resolveSlack('C1', '123.45', 7)
    expect(second.conversationId).toBe(first.conversationId)
    expect(second.previousResponseId).toBe('resp_slack')
    expect(second.isNewConversation).toBe(false)
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveSlack does not duplicate the conversation when a concurrent insert wins the race', async () => {
    db._tables.get(conversations).push({
      id: 'winner',
      source: 'slack',
      slackChannelId: 'C1',
      slackThreadTs: 't1',
      lastResponseId: 'resp_w',
    })
    vi.spyOn(store, '_findSlack').mockResolvedValueOnce(null)

    const result = await store.resolveSlack('C1', 't1', 7)

    expect(result.conversationId).toBe('winner')
    expect(result.previousResponseId).toBe('resp_w')
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveBot opens the conversation of a bot once and reuses it afterwards', async () => {
    const first = await store.resolveBot(4, 5)

    expect(first.conversationId).toBeTruthy()
    expect(first.isNewConversation).toBe(false)
    expect(first.previousResponseId).toBeUndefined()
    expect(first.session.underlyingSession.conversationId).toBe(first.conversationId)
    expect(db._tables.get(conversations)[0]).toMatchObject({ source: 'web', userId: 5, botId: 4 })

    db._tables.get(conversations)[0].lastResponseId = 'resp_bot'
    const second = await store.resolveBot(4, 5)

    expect(second.conversationId).toBe(first.conversationId)
    expect(second.previousResponseId).toBe('resp_bot')
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('resolveBot bounds the replayed history of the bot while resolveWeb replays all of it', async () => {
    const bot = await store.resolveBot(4, 5)
    const web = await store.resolveWeb(null, 5)

    expect(bot.session.wrapped).toBe(true)
    expect(bot.session.underlyingSession.options.maxReplayChars).toBe(BOT_HISTORY_MAX_CHARS)
    expect(web.session.underlyingSession.options.maxReplayChars).toBeNull()
  })

  it('replays stored reasoning only when the provider of the channel does', async () => {
    const bot = await store.resolveBot(4, 5)
    const web = await store.resolveWeb(null, 5)

    expect(bot.session.underlyingSession.options.replaysReasoning).toBe(true)
    expect(web.session.underlyingSession.options.replaysReasoning).toBe(false)
  })

  it('resolveBot does not duplicate the conversation when a concurrent insert wins the race', async () => {
    db._tables.get(conversations).push({ id: 'winner', source: 'web', userId: 5, botId: 4, lastResponseId: null })
    vi.spyOn(store, '_findBot').mockResolvedValueOnce(null)

    const result = await store.resolveBot(4, 5)

    expect(result.conversationId).toBe('winner')
    expect(db._tables.get(conversations)).toHaveLength(1)
  })

  it('getBotMessages returns nothing before the bot has a conversation', async () => {
    expect(await store.getBotMessages(4, 5)).toEqual([])
  })

  it('getBotMessages returns the messages of the bot conversation of the owner in render shape', async () => {
    db._tables
      .get(conversations)
      .push(
        { id: 'bot-conv', source: 'web', userId: 5, botId: 4 },
        { id: 'other-conv', source: 'web', userId: 9, botId: 8 }
      )
    db._tables.get(conversationMessages).push(
      {
        id: 1,
        conversationId: 'bot-conv',
        role: 'assistant',
        parts: [{ type: 'text', content: 'Hi! I am Triager.' }],
        createdAt: new Date(1),
      },
      {
        id: 2,
        conversationId: 'bot-conv',
        role: 'assistant',
        parts: [
          { type: 'routine', routineId: 3, title: 'Triage' },
          { type: 'text', content: 'Two new tickets.' },
        ],
        createdAt: new Date(2),
      },
      { id: 3, conversationId: 'other-conv', role: 'user', parts: [], createdAt: new Date(3) }
    )

    expect(await store.getBotMessages(4, 5)).toEqual([
      { role: 'assistant', parts: [{ type: 'text', content: 'Hi! I am Triager.' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'routine', routineId: 3, title: 'Triage' },
          { type: 'text', content: 'Two new tickets.' },
        ],
      },
    ])
    expect(await store.getBotMessages(8, 5)).toEqual([])
  })

  it('listWeb leaves the conversations of bots out', async () => {
    db._tables
      .get(conversations)
      .push(
        { id: 'chat', source: 'web', userId: 5, title: 'Chat', updatedAt: new Date() },
        { id: 'bot', source: 'web', userId: 5, title: 'Bot', botId: 4, updatedAt: new Date() }
      )

    const list = await store.listWeb(5)
    expect(list.map(c => c.id)).toEqual(['chat'])
  })

  it('searchWeb leaves the conversations of bots out', async () => {
    const searchDb = makeSearchDb([])
    const searchStore = new ConversationStore(searchDb)

    await searchStore.searchWeb(5, 'refund')

    const outer = searchDb.queries.find(query => query.from === conversations)
    expect(outer.where.preds).toContainEqual({ op: 'isNull', col: conversations.botId })
    expect(match({ userId: 5, source: 'web', updatedAt: new Date(), botId: 4 }, outer.where)).toBe(false)
    searchStore.destroy()
  })

  it('cleanupExpired never removes the conversation of a bot, however old', async () => {
    const old = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
    db._tables
      .get(conversations)
      .push(
        { id: 'old-chat', source: 'web', userId: 5, updatedAt: old },
        { id: 'old-bot', source: 'web', userId: 5, botId: 4, updatedAt: old }
      )

    expect(await store.cleanupExpired()).toBe(1)
    expect(db._tables.get(conversations).map(c => c.id)).toEqual(['old-bot'])
  })

  it('saveTurn updates the response id, derives the title, and appends ui messages', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: null })

    await store.saveTurn('c1', {
      lastResponseId: 'resp_new',
      uiMessages: [
        { role: 'user', parts: [{ type: 'text', content: 'How does auth work?' }] },
        { role: 'assistant', parts: [{ type: 'text', content: 'It uses JWT.' }] },
      ],
    })

    const conv = db._tables.get(conversations).find(c => c.id === 'c1')
    expect(conv.lastResponseId).toBe('resp_new')
    expect(conv.title).toBe('How does auth work?')

    const msgs = db._tables.get(conversationMessages)
    expect(msgs).toHaveLength(2)
    expect(msgs[0]).toMatchObject({ conversationId: 'c1', role: 'user' })
    expect(msgs[1]).toMatchObject({ conversationId: 'c1', role: 'assistant' })
  })

  it('countTurns counts the user messages of one conversation', async () => {
    db._tables
      .get(conversationMessages)
      .push(
        { id: 1, conversationId: 'c1', role: 'user', parts: [] },
        { id: 2, conversationId: 'c1', role: 'assistant', parts: [] },
        { id: 3, conversationId: 'c1', role: 'user', parts: [] },
        { id: 4, conversationId: 'c2', role: 'user', parts: [] }
      )

    expect(await store.countTurns('c1')).toBe(2)
    expect(await store.countTurns('c3')).toBe(0)
  })

  it('saveTurn clears the stored token after a turn on a stateless provider, so a later turn cannot resume from it', async () => {
    usesContinuationToken.mockResolvedValue(false)
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: null, lastResponseId: 'resp_old' })

    await store.saveTurn('c1', {
      lastResponseId: 'msg_anthropic',
      channel: 'mcp',
      uiMessages: [{ role: 'user', parts: [{ type: 'text', content: 'Hello' }] }],
    })

    const conv = db._tables.get(conversations).find(c => c.id === 'c1')
    expect(conv.lastResponseId).toBeNull()
    expect(usesContinuationToken).toHaveBeenCalledWith({ channel: 'mcp' })
    expect(db._tables.get(conversationMessages)).toHaveLength(1)
  })

  it('saveTurn stores the items the sdk skipped when the provider held the context', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: null })
    const session = { addItems: vi.fn(async () => {}) }
    const turnItems = [
      { type: 'message', role: 'user', content: 'Hello' },
      { type: 'function_call', id: 'fc_1', callId: 'call_1', name: 'search', arguments: '{}' },
    ]

    await store.saveTurn('c1', {
      lastResponseId: 'resp_new',
      session,
      unpersistedItems: turnItems,
      uiMessages: [{ role: 'user', parts: [{ type: 'text', content: 'Hello' }] }],
    })

    expect(session.addItems).toHaveBeenCalledTimes(1)
    expect(session.addItems).toHaveBeenCalledWith(turnItems)
  })

  it('saveTurn skips the session write when the turn produced no items', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: null })
    const session = { addItems: vi.fn(async () => {}) }

    await store.saveTurn('c1', { session, unpersistedItems: [], uiMessages: [] })

    expect(session.addItems).not.toHaveBeenCalled()
  })

  it('saveTurn leaves the items alone when the sdk already stored them', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: null })
    const session = { addItems: vi.fn(async () => {}) }

    await store.saveTurn('c1', {
      lastResponseId: 'resp_new',
      session,
      unpersistedItems: null,
      uiMessages: [{ role: 'user', parts: [{ type: 'text', content: 'Hello' }] }],
    })

    expect(session.addItems).not.toHaveBeenCalled()
  })

  it('saveTurn keeps an existing title (coalesce)', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5, title: 'Original title' })

    await store.saveTurn('c1', {
      uiMessages: [{ role: 'user', parts: [{ type: 'text', content: 'A different first message' }] }],
    })

    expect(db._tables.get(conversations)[0].title).toBe('Original title')
  })

  it('listWeb returns the user web conversations newest first', async () => {
    const now = Date.now()
    db._tables
      .get(conversations)
      .push(
        { id: 'a', source: 'web', userId: 5, title: 'A', updatedAt: new Date(now - 1000) },
        { id: 'b', source: 'web', userId: 5, title: 'B', updatedAt: new Date(now) },
        { id: 'c', source: 'web', userId: 9, title: 'C', updatedAt: new Date(now) },
        { id: 'd', source: 'slack', userId: 5, title: 'D', updatedAt: new Date(now) }
      )

    const list = await store.listWeb(5)
    expect(list.map(c => c.id)).toEqual(['b', 'a'])
  })

  it('listWeb exposes which conversations came from a schedule', async () => {
    db._tables
      .get(conversations)
      .push(
        { id: 'a', source: 'web', userId: 5, title: 'A', scheduleId: 3, updatedAt: new Date() },
        { id: 'b', source: 'web', userId: 5, title: 'B', scheduleId: null, updatedAt: new Date() }
      )

    const list = await store.listWeb(5)
    expect(list.find(c => c.id === 'a').scheduleId).toBe(3)
    expect(list.find(c => c.id === 'b').scheduleId).toBeNull()
  })

  it('createScheduled opens a web conversation linked to the schedule', async () => {
    const { conversationId, session } = await store.createScheduled(5, 3)

    expect(session.underlyingSession.conversationId).toBe(conversationId)
    const [row] = db._tables.get(conversations)
    expect(row).toMatchObject({ id: conversationId, source: 'web', userId: 5, scheduleId: 3 })
  })

  it('createScheduled conversations are listed and readable like any other', async () => {
    const { conversationId } = await store.createScheduled(5, 3)
    await store.saveTurn(conversationId, {
      uiMessages: [{ role: 'user', parts: [{ type: 'text', content: 'Failed payments' }] }],
    })

    const list = await store.listWeb(5)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: conversationId, title: 'Failed payments', scheduleId: 3 })
    expect(await store.getWebMessages(conversationId, 5)).toHaveLength(1)
  })

  it('listScheduleRuns returns the runs of one schedule newest first with an excerpt of the first answer', async () => {
    const now = Date.now()
    const older = new Date(now - 2000)
    const newer = new Date(now - 1000)
    db._tables
      .get(conversations)
      .push(
        { id: 'r1', source: 'web', userId: 5, scheduleId: 3, title: 'Failed payments', createdAt: older },
        { id: 'r2', source: 'web', userId: 5, scheduleId: 3, title: 'Failed payments', createdAt: newer },
        { id: 'other-schedule', source: 'web', userId: 5, scheduleId: 4, title: 'Other', createdAt: newer },
        { id: 'other-user', source: 'web', userId: 9, scheduleId: 3, title: 'Theirs', createdAt: newer }
      )
    db._tables.get(conversationMessages).push(
      { id: 1, conversationId: 'r1', role: 'user', parts: [{ type: 'text', content: 'Q' }], createdAt: older },
      {
        id: 2,
        conversationId: 'r1',
        role: 'assistant',
        parts: [{ type: 'text', content: '**3** failed' }],
        createdAt: newer,
      },
      {
        id: 3,
        conversationId: 'r1',
        role: 'assistant',
        parts: [{ type: 'text', content: 'Follow-up' }],
        createdAt: new Date(now),
      },
      {
        id: 4,
        conversationId: 'other-user',
        role: 'assistant',
        parts: [{ type: 'text', content: 'Theirs' }],
        createdAt: newer,
      }
    )

    const runs = await store.listScheduleRuns(3, 5)

    expect(runs).toEqual([
      { id: 'r2', title: 'Failed payments', createdAt: newer, excerpt: null },
      { id: 'r1', title: 'Failed payments', createdAt: older, excerpt: '3 failed' },
    ])
  })

  it('getScheduleRunMessages returns only the scheduled question and its first answer', async () => {
    db._tables.get(conversations).push({ id: 'r1', source: 'web', userId: 5, scheduleId: 3 })
    db._tables.get(conversationMessages).push(
      { id: 1, conversationId: 'r1', role: 'user', parts: [{ type: 'text', content: 'Q' }], createdAt: new Date(1) },
      {
        id: 2,
        conversationId: 'r1',
        role: 'assistant',
        parts: [{ type: 'text', content: 'Answer' }],
        createdAt: new Date(2),
      },
      {
        id: 3,
        conversationId: 'r1',
        role: 'user',
        parts: [{ type: 'text', content: 'Follow-up' }],
        createdAt: new Date(3),
      },
      { id: 4, conversationId: 'r1', role: 'assistant', parts: [], createdAt: new Date(4) }
    )

    const messages = await store.getScheduleRunMessages('r1', { scheduleId: 3, userId: 5 })

    expect(messages).toEqual([
      { role: 'user', content: 'Q' },
      { role: 'assistant', parts: [{ type: 'text', content: 'Answer' }] },
    ])
  })

  it('getScheduleRunMessages returns the question alone while the run has not answered yet', async () => {
    db._tables.get(conversations).push({ id: 'r1', source: 'web', userId: 5, scheduleId: 3 })
    db._tables.get(conversationMessages).push({
      id: 1,
      conversationId: 'r1',
      role: 'user',
      parts: [{ type: 'text', content: 'Q' }],
      createdAt: new Date(1),
    })

    expect(await store.getScheduleRunMessages('r1', { scheduleId: 3, userId: 5 })).toEqual([
      { role: 'user', content: 'Q' },
    ])
  })

  it('getScheduleRunMessages returns null for a run of another schedule, of another owner, or unknown', async () => {
    db._tables
      .get(conversations)
      .push(
        { id: 'other-schedule', source: 'web', userId: 5, scheduleId: 4 },
        { id: 'other-owner', source: 'web', userId: 9, scheduleId: 3 }
      )

    expect(await store.getScheduleRunMessages('other-schedule', { scheduleId: 3, userId: 5 })).toBeNull()
    expect(await store.getScheduleRunMessages('other-owner', { scheduleId: 3, userId: 5 })).toBeNull()
    expect(await store.getScheduleRunMessages('missing', { scheduleId: 3, userId: 5 })).toBeNull()
  })

  it('listScheduleRuns returns an empty list for a schedule that never ran', async () => {
    expect(await store.listScheduleRuns(3, 5)).toEqual([])
  })

  it('listWeb excludes conversations older than 14 days', async () => {
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)
    db._tables.get(conversations).push({ id: 'old', source: 'web', userId: 5, title: 'old', updatedAt: old })

    const list = await store.listWeb(5)
    expect(list).toHaveLength(0)
  })

  it('searchWeb attaches a snippet of the content match and none when only the title matched', async () => {
    const updatedAt = new Date()
    const searchStore = new ConversationStore(
      makeSearchDb([
        { id: 'a', title: 'Shopify refund', scheduleId: null, updatedAt, createdAt: updatedAt, matchedText: null },
        {
          id: 'b',
          title: 'Vague title',
          scheduleId: 3,
          updatedAt,
          createdAt: updatedAt,
          matchedText: 'We checked the\n\nrefund window',
        },
      ])
    )

    const results = await searchStore.searchWeb(5, 'refund')

    expect(results).toEqual([
      { id: 'a', title: 'Shopify refund', scheduleId: null, updatedAt, createdAt: updatedAt },
      {
        id: 'b',
        title: 'Vague title',
        scheduleId: 3,
        updatedAt,
        createdAt: updatedAt,
        snippet: 'We checked the refund window',
      },
    ])
    searchStore.destroy()
  })

  it('searchWeb only searches the user web conversations inside the retention window, newest first', async () => {
    const searchDb = makeSearchDb([])
    const searchStore = new ConversationStore(searchDb)
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)

    await searchStore.searchWeb(5, 'refund')

    const outer = searchDb.queries.find(query => query.from === conversations)
    expect(match({ userId: 5, source: 'web', updatedAt: new Date() }, outer.where)).toBe(true)
    expect(match({ userId: 9, source: 'web', updatedAt: new Date() }, outer.where)).toBe(false)
    expect(match({ userId: 5, source: 'slack', updatedAt: new Date() }, outer.where)).toBe(false)
    expect(match({ userId: 5, source: 'web', updatedAt: old }, outer.where)).toBe(false)
    expect(outer.orderBy).toEqual([{ dir: 'desc', col: conversations.updatedAt }])
    searchStore.destroy()
  })

  it('searchWeb matches the title or the user and assistant text, with like wildcards escaped', async () => {
    const searchDb = makeSearchDb([])
    const searchStore = new ConversationStore(searchDb)

    await searchStore.searchWeb(5, '50%_off')

    const pattern = '%50\\%\\_off%'
    const outer = searchDb.queries.find(query => query.from === conversations)
    const inner = searchDb.queries.find(query => query.from !== conversations)
    const titleOrContent = outer.where.preds.find(pred => pred.op === 'or')
    expect(titleOrContent.preds).toEqual([
      { op: 'ilike', col: conversations.title, val: pattern },
      { op: 'isNotNull', col: outer.lateral.text },
    ])
    expect(inner.where.preds).toContainEqual({
      op: 'eq',
      col: conversationMessages.conversationId,
      val: conversations.id,
    })
    expect(inner.where.preds).toContainEqual({
      op: 'inArray',
      col: conversationMessages.role,
      vals: ['user', 'assistant'],
    })
    expect(inner.where.preds.some(pred => pred.__sql && pred.values.includes(pattern))).toBe(true)
    expect(inner.limit).toBe(1)
    searchStore.destroy()
  })

  it('getWebMessages returns null when the conversation is not owned by the user', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 99 })
    expect(await store.getWebMessages('c1', 5)).toBeNull()
  })

  it('getWebMessages returns the messages for the owner in render shape', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5 })
    db._tables
      .get(conversationMessages)
      .push(
        { id: 1, conversationId: 'c1', role: 'user', parts: [{ type: 'text', content: 'hi' }], createdAt: new Date(1) },
        { id: 2, conversationId: 'c1', role: 'assistant', parts: [], createdAt: new Date(2) }
      )

    const msgs = await store.getWebMessages('c1', 5)
    expect(msgs).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', parts: [] },
    ])
  })

  it('getWebMessages exposes invoked skills on user messages', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5 })
    db._tables.get(conversationMessages).push({
      id: 1,
      conversationId: 'c1',
      role: 'user',
      parts: [
        { type: 'skill', skillId: 5, name: 'bug-triage' },
        { type: 'text', content: 'hi' },
      ],
      createdAt: new Date(1),
    })

    const msgs = await store.getWebMessages('c1', 5)
    expect(msgs).toEqual([{ role: 'user', content: 'hi', skills: [{ id: 5, name: 'bug-triage' }] }])
  })

  it('getInvokedSkillIds keeps the skills of the user and never one of a bot, which is launched by name', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'bot', userId: 5 })
    db._tables.get(conversationMessages).push({
      id: 1,
      conversationId: 'c1',
      role: 'user',
      parts: [
        { type: 'skill', name: 'refund-reply' },
        { type: 'skill', skillId: 5, name: 'bug-triage' },
        { type: 'text', content: 'order 123' },
      ],
      createdAt: new Date(1),
    })

    expect(await store.getInvokedSkillIds('c1')).toEqual([5])
  })

  it('deleteWeb removes an owned conversation and reports it', async () => {
    db._tables.get(conversations).push({ id: 'c1', source: 'web', userId: 5 })
    expect(await store.deleteWeb('c1', 5)).toBe(true)
    expect(db._tables.get(conversations)).toHaveLength(0)

    expect(await store.deleteWeb('missing', 5)).toBe(false)
  })

  it('cleanupExpired deletes only conversations older than 14 days', async () => {
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)
    const fresh = new Date()
    db._tables
      .get(conversations)
      .push(
        { id: 'old', source: 'web', userId: 5, updatedAt: old },
        { id: 'fresh', source: 'web', userId: 5, updatedAt: fresh }
      )

    const removed = await store.cleanupExpired()
    expect(removed).toBe(1)
    expect(db._tables.get(conversations).map(c => c.id)).toEqual(['fresh'])
  })

  it('destroy clears the cleanup interval', () => {
    expect(() => store.destroy()).not.toThrow()
  })
})
