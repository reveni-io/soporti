import { describe, it, expect, vi, beforeEach } from 'vitest'
import { asc } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  or: (...preds) => ({ op: 'or', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
  lt: (col, val) => ({ op: 'lt', col, val }),
  gt: (col, val) => ({ op: 'gt', col, val }),
  gte: (col, val) => ({ op: 'gte', col, val }),
  inArray: (col, val) => ({ op: 'inArray', col, val }),
}))

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const record = step => value => {
    call.steps[step] = value
    return chain
  }
  const chain = {
    from: () => chain,
    where: record('where'),
    set: record('set'),
    values: record('values'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    orderBy: record('orderBy'),
    limit: record('limit'),
    onConflictDoNothing: () => {
      call.steps.onConflictDoNothing = true
      return chain
    },
    then: (resolve, reject) => {
      const next = queue.shift()
      return Promise.resolve(next ?? []).then(resolve, reject)
    },
  }
  return chain
}

const db = {
  select: () => makeChain('select'),
  insert: () => makeChain('insert'),
  update: () => makeChain('update'),
  delete: () => makeChain('delete'),
  transaction: run => run(db),
}

vi.mock('./index.js', () => ({ getDb: () => db }))

const { scheduleInputItems: table, schedules } = await import('./schema.js')
const {
  deferItems,
  findGivenUpKeys,
  findSettledKeys,
  finishItems,
  listRetryItems,
  pruneItems,
  resetInputProgress,
  retireItems,
  settleTemporaryFailures,
  spendAttempt,
  startItems,
} = await import('./schedule-input-items.js')

const ITEMS = [
  { key: 'zendesk:101:9001', ref: '101' },
  { key: 'zendesk:102:9002', ref: '102' },
]

beforeEach(() => {
  queue = []
  calls = []
})

describe('schedule input items', () => {
  it('lists the oldest 200 pending items of a source that have attempts left', async () => {
    queue.push([{ itemKey: 'zendesk:101:9001', ref: '101' }])

    expect(await listRetryItems(4, 'zendesk')).toEqual([{ itemKey: 'zendesk:101:9001', ref: '101' }])
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: table.scheduleId, val: 4 },
        { op: 'eq', col: table.source, val: 'zendesk' },
        { op: 'eq', col: table.status, val: 'pending' },
        { op: 'lt', col: table.attempts, val: 3 },
      ],
    })
    expect(calls[0].steps.orderBy).toEqual(asc(table.id))
    expect(calls[0].steps.limit).toBe(200)
  })

  it('finds the keys that are done or out of attempts', async () => {
    queue.push([{ itemKey: 'zendesk:101:9001' }])

    const settled = await findSettledKeys(4, ['zendesk:101:9001', 'zendesk:102:9002'])

    expect([...settled]).toEqual(['zendesk:101:9001'])
    expect(calls[0].steps.where.preds[1]).toEqual({
      op: 'or',
      preds: [
        { op: 'eq', col: table.status, val: 'done' },
        { op: 'gte', col: table.attempts, val: 3 },
      ],
    })
  })

  it('finds the keys still pending that used up their attempts, which no run picks up again', async () => {
    queue.push([{ itemKey: 'zendesk:102:9002' }])

    const givenUp = await findGivenUpKeys(4, ['zendesk:101:9001', 'zendesk:102:9002'])

    expect([...givenUp]).toEqual(['zendesk:102:9002'])
    expect(calls).toHaveLength(1)
    expect(calls[0].steps.where.preds.slice(1)).toEqual([
      { op: 'eq', col: table.status, val: 'pending' },
      { op: 'gte', col: table.attempts, val: 3 },
    ])
  })

  it('skips the queries when there is nothing to look up or write', async () => {
    expect(await findSettledKeys(4, [])).toEqual(new Set())
    expect(await findGivenUpKeys(4, [])).toEqual(new Set())
    expect(await startItems(4, 'zendesk', [])).toEqual([])
    await deferItems(4, 'zendesk', [])
    await finishItems(4, [])
    await retireItems(4, [])

    expect(calls).toEqual([])
  })

  it('starts items as pending with a first attempt, and counts one more attempt when they come back', async () => {
    await startItems(4, 'zendesk', ITEMS)

    expect(calls[1].op).toBe('insert')
    expect(calls[1].steps.values).toEqual([
      { scheduleId: 4, source: 'zendesk', itemKey: 'zendesk:101:9001', ref: '101', status: 'pending', attempts: 1 },
      { scheduleId: 4, source: 'zendesk', itemKey: 'zendesk:102:9002', ref: '102', status: 'pending', attempts: 1 },
    ])
    expect(calls[1].steps.onConflictDoUpdate.target).toEqual([table.scheduleId, table.itemKey])
    expect(calls[1].steps.onConflictDoUpdate.set).toHaveProperty('attempts')
  })

  it('returns the items an earlier run worked on, even when their attempt was given back', async () => {
    queue = [[{ itemKey: 'zendesk:101:9001' }]]

    expect(await startItems(4, 'zendesk', ITEMS)).toEqual(['zendesk:101:9001'])
    expect(calls.map(call => call.op)).toEqual(['select', 'insert'])
    expect(calls[0].steps.where.preds.at(-1)).toEqual({
      op: 'or',
      preds: [
        { op: 'gt', col: table.attempts, val: 0 },
        { op: 'gt', col: table.updatedAt, val: table.createdAt },
      ],
    })
  })

  it('defers items without spending an attempt and keeps the ones already recorded', async () => {
    await deferItems(4, 'gmail', [{ key: 'gmail:t1:m1', ref: 't1' }])

    expect(calls[0].steps.values).toEqual([
      { scheduleId: 4, source: 'gmail', itemKey: 'gmail:t1:m1', ref: 't1', status: 'pending', attempts: 0 },
    ])
    expect(calls[0].steps.onConflictDoNothing).toBe(true)
  })

  it('marks finished items as done', async () => {
    await finishItems(4, ['zendesk:101:9001'])

    expect(calls[0].steps.set).toMatchObject({ status: 'done' })
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: table.scheduleId, val: 4 },
        { op: 'inArray', col: table.itemKey, val: ['zendesk:101:9001'] },
      ],
    })
  })

  it('spends one attempt on items whose check failed, and nothing when there are none', async () => {
    await spendAttempt(4, [])
    expect(calls).toEqual([])

    await spendAttempt(4, ['zendesk:101:9001'])

    expect(calls).toHaveLength(1)
    expect(calls[0].op).toBe('update')
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: table.scheduleId, val: 4 },
        { op: 'inArray', col: table.itemKey, val: ['zendesk:101:9001'] },
      ],
    })
  })

  it('gives the attempt back after a temporary failure, but stops retrying items first seen over 24 hours ago', async () => {
    const now = new Date('2026-12-29T10:00:00Z')
    const dayBefore = new Date('2026-12-28T10:00:00Z')
    const keys = ['gmail:t1:m1', 'gmail:t2:m2']

    await settleTemporaryFailures(4, keys, now)

    expect(calls.map(call => call.op)).toEqual(['update', 'update'])
    expect(calls[0].steps.set).toEqual({ attempts: expect.anything(), updatedAt: now })
    expect(new PgDialect().sqlToQuery(calls[0].steps.set.attempts)).toEqual({
      sql: 'greatest("schedule_input_items"."attempts" - 1, 0)',
      params: [],
    })
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        {
          op: 'and',
          preds: [
            { op: 'eq', col: table.scheduleId, val: 4 },
            { op: 'inArray', col: table.itemKey, val: keys },
          ],
        },
        { op: 'gte', col: table.createdAt, val: dayBefore },
      ],
    })
    expect(calls[1].steps.set).toEqual({ attempts: 3, updatedAt: now })
    expect(calls[1].steps.where.preds[1]).toEqual({ op: 'lt', col: table.createdAt, val: dayBefore })
  })

  it('settles no temporary failure when there is none', async () => {
    await settleTemporaryFailures(4, [])

    expect(calls).toEqual([])
  })

  it('retires items by spending all their attempts', async () => {
    await retireItems(4, ['zendesk:101:9001'])

    expect(calls[0].steps.set).toMatchObject({ attempts: 3 })
  })

  it('prunes the items of a schedule untouched since a date', async () => {
    const before = new Date('2026-11-15T00:00:00Z')

    await pruneItems(4, before)

    expect(calls[0].op).toBe('delete')
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: table.scheduleId, val: 4 },
        { op: 'lt', col: table.updatedAt, val: before },
      ],
    })
  })

  it('restarts the input window and drops the pending items when the input changes', async () => {
    await resetInputProgress(4)

    expect(calls.map(call => call.op)).toEqual(['update', 'delete'])
    expect(calls[0].steps.set).toEqual({ inputCheckedAt: null })
    expect(calls[0].steps.where).toEqual({ op: 'eq', col: schedules.id, val: 4 })
    expect(calls[1].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: table.scheduleId, val: 4 },
        { op: 'eq', col: table.status, val: 'pending' },
      ],
    })
  })
})
