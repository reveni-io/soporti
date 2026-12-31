import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function makeChain(op, columns) {
  const call = { op, columns, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    where: condition => {
      call.steps.where = condition
      return chain
    },
    orderBy: () => chain,
    limit: () => chain,
    set: v => {
      call.steps.set = v
      return chain
    },
    values: v => {
      call.steps.values = v
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }

  return chain
}

vi.mock('./index.js', () => {
  return {
    getDb: () => {
      return {
        select: columns => makeChain('select', columns),
        insert: () => makeChain('insert'),
        update: () => makeChain('update'),
        delete: () => makeChain('delete'),
      }
    },
  }
})

const {
  listFlows,
  getFlow,
  createFlow,
  updateFlow,
  setFlowEnabled,
  deleteFlow,
  listEnabledFlows,
  setFlowCheckedAt,
  turnFlowOff,
  findFlowToRun,
} = await import('./flows.js')

const GRAPH = { blocks: [], lines: [] }
const ROW = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: GRAPH }

beforeEach(() => {
  queue = []
  calls = []
})

describe('listFlows', () => {
  it('returns the flows of the user', async () => {
    queue = [[ROW]]

    expect(await listFlows(7)).toEqual([ROW])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '"flows"."user_id" = $1',
      params: [7],
    })
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('getFlow', () => {
  it('returns the flow only when the user owns it, or null', async () => {
    queue = [[ROW], []]

    expect(await getFlow(3, 7)).toEqual(ROW)
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
    expect(await getFlow(3, 8)).toBeNull()
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 8],
    })
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
  })
})

describe('createFlow', () => {
  it('inserts the flow for its owner', async () => {
    queue = [[ROW]]

    expect(await createFlow(7, { name: ROW.name, graph: GRAPH })).toEqual(ROW)
    expect(calls.map(call => call.op)).toEqual(['insert'])
    expect(calls[0].steps.values).toEqual({ userId: 7, name: ROW.name, graph: GRAPH })
  })
})

describe('updateFlow', () => {
  it('saves the flow and leaves it on or off when it can run', async () => {
    queue = [[ROW]]

    expect(await updateFlow(3, 7, { name: ROW.name, graph: GRAPH, isReady: true })).toEqual(ROW)
    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ name: ROW.name, graph: GRAPH, updatedAt: expect.any(Date) })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
  })

  it('turns the flow off when it cannot run', async () => {
    queue = [[ROW]]

    await updateFlow(3, 7, { name: ROW.name, graph: GRAPH, isReady: false })

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ name: ROW.name, graph: GRAPH, enabled: false, updatedAt: expect.any(Date) })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
  })

  it('starts watching again from now when the start of the flow changed', async () => {
    queue = [[ROW]]

    await updateFlow(3, 7, { name: ROW.name, graph: GRAPH, isReady: true, restartsTrigger: true })

    const { updatedAt, triggerCheckedAt, watchedSince } = calls[0].steps.set

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
    expect(calls[0].steps.set).toEqual({ name: ROW.name, graph: GRAPH, updatedAt, triggerCheckedAt, watchedSince })
    expect(triggerCheckedAt).toBeInstanceOf(Date)
    expect(triggerCheckedAt).toBe(updatedAt)
    expect(watchedSince).toBe(updatedAt)
  })
})

describe('setFlowEnabled', () => {
  it('turns the flow on and starts looking for what starts it from now, unless it was on already', async () => {
    queue = [[{ ...ROW, enabled: true }]]

    expect(await setFlowEnabled(3, 7, true)).toEqual({ ...ROW, enabled: true })
    expect(calls.map(call => call.op)).toEqual(['update'])

    const { triggerCheckedAt, watchedSince, updatedAt } = calls[0].steps.set

    expect(Object.keys(calls[0].steps.set)).toEqual(['enabled', 'triggerCheckedAt', 'watchedSince', 'updatedAt'])
    expect(calls[0].steps.set.enabled).toBe(true)
    expect(updatedAt).toBeInstanceOf(Date)
    expect(new PgDialect().sqlToQuery(triggerCheckedAt)).toEqual({
      sql: 'case when "flows"."enabled" = $1 then "flows"."trigger_checked_at" else $2 end',
      params: [true, updatedAt],
      typings: expect.anything(),
    })
    expect(new PgDialect().sqlToQuery(watchedSince)).toEqual({
      sql: 'case when "flows"."enabled" = $1 then "flows"."watched_since" else $2 end',
      params: [true, updatedAt],
      typings: expect.anything(),
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
  })

  it('forgets where the checks were when turning off, and moves the watch mark only when the flow was on', async () => {
    queue = [[ROW]]

    await setFlowEnabled(3, 7, false)

    const { triggerCheckedAt, watchedSince, updatedAt } = calls[0].steps.set

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(triggerCheckedAt).toBeNull()
    expect(new PgDialect().sqlToQuery(watchedSince)).toMatchObject({
      sql: 'case when "flows"."enabled" = $1 then "flows"."watched_since" else $2 end',
      params: [false, updatedAt],
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
  })
})

describe('deleteFlow', () => {
  it('deletes the flow only when the user owns it, and says whether it did', async () => {
    queue = [[{ id: 3 }], []]

    expect(await deleteFlow(3, 7)).toBe(true)
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 7],
    })
    expect(await deleteFlow(3, 8)).toBe(false)
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."user_id" = $2)',
      params: [3, 8],
    })
    expect(calls.map(call => call.op)).toEqual(['delete', 'delete'])
  })
})

describe('listEnabledFlows', () => {
  it('returns the flows that are on with their name, which the notices of a run they start show', async () => {
    const row = {
      id: 3,
      userId: 7,
      name: ROW.name,
      graph: GRAPH,
      triggerCheckedAt: null,
      watchedSince: new Date('2026-12-20T18:00:00Z'),
    }

    queue = [[row]]

    expect(await listEnabledFlows()).toEqual([row])
    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(Object.keys(calls[0].columns)).toEqual(['id', 'userId', 'name', 'graph', 'triggerCheckedAt', 'watchedSince'])
  })
})

describe('turnFlowOff', () => {
  it('turns the flow off only while it is still as the check read it, and says whether it did', async () => {
    const readAt = new Date('2026-12-21T09:00:00Z')

    queue = [[{ id: 3 }], []]

    expect(await turnFlowOff(3, readAt)).toBe(true)
    expect(await turnFlowOff(3, readAt)).toBe(false)
    expect(calls.map(call => call.op)).toEqual(['update', 'update'])
    expect(calls[0].steps.set).toEqual({
      enabled: false,
      triggerCheckedAt: null,
      watchedSince: expect.any(Date),
      updatedAt: expect.any(Date),
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."trigger_checked_at" = $2)',
      params: [3, readAt.toISOString()],
    })
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."trigger_checked_at" = $2)',
      params: [3, readAt.toISOString()],
    })
  })
})

describe('setFlowCheckedAt', () => {
  it('stores up to when the flow has checked what starts it, unless an edit moved it meanwhile', async () => {
    const readAt = new Date('2026-12-21T09:00:00Z')
    const checkedAt = new Date('2026-12-21T09:01:00Z')

    await setFlowCheckedAt(3, checkedAt, readAt)

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ triggerCheckedAt: checkedAt })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."trigger_checked_at" = $2)',
      params: [3, readAt.toISOString()],
    })
  })

  it('stores the first check only while the flow has none', async () => {
    const checkedAt = new Date('2026-12-21T09:01:00Z')

    await setFlowCheckedAt(3, checkedAt, null)

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ triggerCheckedAt: checkedAt })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."trigger_checked_at" is null)',
      params: [3],
    })
  })
})

describe('findFlowToRun', () => {
  it('returns the flow with its owner, or null when it is gone', async () => {
    queue = [[{ id: 3, userId: 7, graph: GRAPH }], []]

    expect(await findFlowToRun(3)).toEqual({ id: 3, userId: 7, graph: GRAPH })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '"flows"."id" = $1',
      params: [3],
    })
    expect(await findFlowToRun(4)).toBeNull()
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: '"flows"."id" = $1',
      params: [4],
    })
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
  })
})
