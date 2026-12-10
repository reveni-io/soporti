import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
}))

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    where: value => {
      call.steps.where = value
      return chain
    },
    orderBy: () => chain,
    values: value => {
      call.steps.values = value
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }
  return chain
}

const db = {
  select: () => makeChain('select'),
  insert: () => makeChain('insert'),
  delete: () => makeChain('delete'),
  execute: statement => {
    calls.push({ op: 'execute', steps: { statement } })
    return Promise.resolve([])
  },
  transaction: fn => fn(db),
}

vi.mock('./index.js', () => ({ getDb: () => db }))

const { botMemories } = await import('./schema.js')
const { listBotMemories, saveBotMemory, deleteBotMemory, clearBotMemories } = await import('./bot-memories.js')

const SCOPE = { botId: 4, userId: 7 }
const OWNED = {
  op: 'and',
  preds: [
    { op: 'eq', col: botMemories.botId, val: 4 },
    { op: 'eq', col: botMemories.userId, val: 7 },
  ],
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('listBotMemories', () => {
  it('returns the memories of the bot scoped to its owner', async () => {
    const rows = [{ id: 2, content: 'b' }]
    queue = [rows]

    expect(await listBotMemories(SCOPE)).toEqual(rows)
    expect(calls[0].steps.where).toEqual(OWNED)
  })
})

describe('saveBotMemory', () => {
  it('inserts the memory for the bot and its owner when there is room', async () => {
    const memory = { id: 5, content: 'Warned about CHK-123' }
    queue = [[{ id: 1 }], [memory]]

    const saved = await saveBotMemory(SCOPE, { content: memory.content, keep: 50 })

    expect(saved).toEqual({ memory })
    expect(calls[2].steps.values).toEqual({ botId: 4, userId: 7, content: memory.content })
    expect(calls.filter(call => call.op === 'delete')).toHaveLength(0)
  })

  it('refuses a new memory when the bot is full, without inserting or deleting anything', async () => {
    queue = [[{ id: 3 }, { id: 2 }]]

    const saved = await saveBotMemory(SCOPE, { content: 'new', keep: 2 })

    expect(saved).toEqual({ full: true })
    expect(calls.map(call => call.op)).toEqual(['execute', 'select'])
  })

  it('returns null and inserts nothing when the memory to replace does not exist', async () => {
    queue = [[]]

    expect(await saveBotMemory(SCOPE, { content: 'new', replaces: 9, keep: 50 })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['execute', 'delete'])
    expect(calls[1].steps.where).toEqual({ op: 'and', preds: [{ op: 'eq', col: botMemories.id, val: 9 }, OWNED] })
  })

  it('replaces a memory even when the bot is full', async () => {
    const memory = { id: 6, content: 'new' }
    queue = [[{ id: 9 }], [memory]]

    const saved = await saveBotMemory(SCOPE, { content: 'new', replaces: 9, keep: 1 })

    expect(saved).toEqual({ memory })
    expect(calls.map(call => call.op)).toEqual(['execute', 'delete', 'insert'])
  })
})

describe('saveBotMemory locking', () => {
  it('takes the per-bot advisory lock before it counts the memories', async () => {
    queue = [[], [{ id: 5, content: 'x' }]]

    await saveBotMemory(SCOPE, { content: 'x', keep: 50 })

    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'insert'])
    const { queryChunks } = calls[0].steps.statement
    const text = queryChunks.map(chunk => chunk.value?.join('') ?? '').join('')
    expect(text).toContain('pg_advisory_xact_lock')
    expect(queryChunks).toContain(4)
  })

  it('takes the lock before deleting the memory to replace', async () => {
    queue = [[{ id: 9 }], [{ id: 6, content: 'x' }]]

    await saveBotMemory(SCOPE, { content: 'x', replaces: 9, keep: 50 })

    expect(calls.map(call => call.op)).toEqual(['execute', 'delete', 'insert'])
  })
})

describe('deleteBotMemory', () => {
  it('reports whether an owned memory was deleted', async () => {
    queue = [[{ id: 3 }], []]

    expect(await deleteBotMemory(3, SCOPE)).toBe(true)
    expect(await deleteBotMemory(3, SCOPE)).toBe(false)
    expect(calls[0].steps.where).toEqual({ op: 'and', preds: [{ op: 'eq', col: botMemories.id, val: 3 }, OWNED] })
  })
})

describe('clearBotMemories', () => {
  it('deletes every memory of the bot scoped to its owner', async () => {
    await clearBotMemories(SCOPE)

    expect(calls).toHaveLength(1)
    expect(calls[0].op).toBe('delete')
    expect(calls[0].steps.where).toEqual(OWNED)
  })
})
