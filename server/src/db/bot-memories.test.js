import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
  inArray: (col, val) => ({ op: 'inArray', col, val }),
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
  it('inserts the memory for the bot and its owner and drops nothing within the cap', async () => {
    const memory = { id: 5, content: 'Warned about CHK-123' }
    queue = [[memory], [memory]]

    const saved = await saveBotMemory(SCOPE, { content: memory.content, keep: 50 })

    expect(saved).toEqual({ memory, dropped: [] })
    expect(calls[0].steps.values).toEqual({ botId: 4, userId: 7, content: memory.content })
    expect(calls.filter(call => call.op === 'delete')).toHaveLength(0)
  })

  it('returns null and inserts nothing when the memory to replace does not exist', async () => {
    queue = [[]]

    expect(await saveBotMemory(SCOPE, { content: 'new', replaces: 9, keep: 50 })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['delete'])
    expect(calls[0].steps.where).toEqual({ op: 'and', preds: [{ op: 'eq', col: botMemories.id, val: 9 }, OWNED] })
  })

  it('deletes the replaced memory before inserting the new one', async () => {
    const memory = { id: 6, content: 'new' }
    queue = [[{ id: 9 }], [memory], [memory]]

    const saved = await saveBotMemory(SCOPE, { content: 'new', replaces: 9, keep: 50 })

    expect(saved.memory).toEqual(memory)
    expect(calls.map(call => call.op)).toEqual(['delete', 'insert', 'select'])
  })

  it('drops the memories past the cap, oldest last, and returns them', async () => {
    const newest = { id: 8, content: 'c' }
    const older = { id: 7, content: 'b' }
    const oldest = { id: 6, content: 'a' }
    queue = [[newest], [newest, older, oldest], [oldest]]

    const saved = await saveBotMemory(SCOPE, { content: 'c', keep: 2 })

    expect(saved.dropped).toEqual([oldest])
    expect(calls[2].steps.where).toEqual({
      op: 'and',
      preds: [OWNED, { op: 'inArray', col: botMemories.id, val: [6] }],
    })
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
