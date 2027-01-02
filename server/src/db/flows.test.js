import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { FLOW_MAX_PER_USER } from '../constants.js'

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
    for: mode => {
      call.steps.for = mode
      return chain
    },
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

function makeDb(prefix) {
  return {
    select: columns => makeChain(`${prefix}select`, columns),
    insert: () => makeChain(`${prefix}insert`),
    update: () => makeChain(`${prefix}update`),
    delete: () => makeChain(`${prefix}delete`),
    transaction: work => work(makeDb('tx.')),
  }
}

vi.mock('./index.js', () => {
  return { getDb: () => makeDb('') }
})

const {
  listFlows,
  getFlow,
  createFlow,
  updateFlow,
  setFlowEnabled,
  deleteFlow,
  listEnabledFlows,
  findEnabledFlow,
  setFlowCheckedAt,
  turnFlowOff,
  findFlowToRun,
} = await import('./flows.js')

const OWNED_FLOW_SQL = '("flows"."id" = $1 and "flows"."user_id" = $2)'
const NOT_SAVED_LATER_SQL = `(${OWNED_FLOW_SQL} and ("flows"."saved_at" is null or "flows"."saved_at" <= $3))`
const CHECKED_AT_UNCHANGED_SQL = '("flows"."id" = $1 and "flows"."trigger_checked_at" = $2)'
const OWNER_SQL = '"flows"."user_id" = $1'
const FLOW_ID_SQL = '"flows"."id" = $1'
const WATCHED_SINCE_ON_SQL = 'case when "flows"."enabled" = $1 then "flows"."watched_since" else $2 end'

const FLOW_NAME = 'Urgent tickets to Slack'

beforeEach(() => {
  queue = []
  calls = []
})

describe('listFlows', () => {
  it('returns the flows of the user', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }

    queue = [[row]]

    expect(await listFlows(7)).toEqual([row])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: OWNER_SQL,
      params: [7],
    })
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('getFlow', () => {
  it('returns the flow only when the user owns it, or null', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }

    queue = [[row], []]

    expect(await getFlow(3, 7)).toEqual(row)
    expect(Object.keys(calls[0].columns)).toEqual(['id', 'name', 'enabled', 'graph', 'savedAt', 'updatedAt'])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: OWNED_FLOW_SQL,
      params: [3, 7],
    })
    expect(await getFlow(3, 8)).toBeNull()
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: OWNED_FLOW_SQL,
      params: [3, 8],
    })
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
  })
})

describe('createFlow', () => {
  it('inserts the flow for an owner one under the limit, counting their flows under a lock on the owner', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }

    queue = [[{ id: 7 }], [{ total: FLOW_MAX_PER_USER - 1 }], [row]]

    expect(await createFlow(7, { name: row.name, graph })).toEqual({ flow: row })
    expect(calls.map(call => call.op)).toEqual(['tx.select', 'tx.select', 'tx.insert'])
    expect(calls[0].steps.for).toBe('update')
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({ sql: '"users"."id" = $1', params: [7] })
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: OWNER_SQL,
      params: [7],
    })
    expect(calls[2].steps.values).toEqual({ userId: 7, name: row.name, graph })
  })

  it('makes no flow once its owner reaches the limit', async () => {
    const graph = { blocks: [], lines: [] }

    queue = [[{ id: 7 }], [{ total: FLOW_MAX_PER_USER }]]

    expect(await createFlow(7, { name: FLOW_NAME, graph })).toEqual({ limitReached: true })
    expect(calls.map(call => call.op)).toEqual(['tx.select', 'tx.select'])
  })
})

describe('updateFlow', () => {
  it('saves the flow and leaves it on or off when it can run, unless a save that arrived later is stored', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }
    const receivedAt = new Date()

    queue = [[row]]

    expect(await updateFlow(3, 7, { name: row.name, graph, isReady: true, receivedAt })).toEqual(row)
    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ name: row.name, graph, savedAt: receivedAt, updatedAt: expect.any(Date) })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: NOT_SAVED_LATER_SQL,
      params: [3, 7, receivedAt.toISOString()],
    })
  })

  it('turns the flow off when it cannot run', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }
    const receivedAt = new Date()

    queue = [[row]]

    await updateFlow(3, 7, { name: row.name, graph, isReady: false, receivedAt })

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({
      name: row.name,
      graph,
      savedAt: receivedAt,
      enabled: false,
      updatedAt: expect.any(Date),
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: NOT_SAVED_LATER_SQL,
      params: [3, 7, receivedAt.toISOString()],
    })
  })

  it('starts watching again from now when the start of the flow changed', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }
    const receivedAt = new Date()

    queue = [[row]]

    await updateFlow(3, 7, { name: row.name, graph, isReady: true, isTriggerChanged: true, receivedAt })

    const { updatedAt, triggerCheckedAt, watchedSince } = calls[0].steps.set

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: NOT_SAVED_LATER_SQL,
      params: [3, 7, receivedAt.toISOString()],
    })
    expect(calls[0].steps.set).toEqual({
      name: row.name,
      graph,
      savedAt: receivedAt,
      updatedAt,
      triggerCheckedAt,
      watchedSince,
    })
    expect(triggerCheckedAt).toBeInstanceOf(Date)
    expect(triggerCheckedAt).toBe(updatedAt)
    expect(watchedSince).toBe(updatedAt)
  })
})

describe('setFlowEnabled', () => {
  it('turns the flow on and starts looking for what starts it from now, unless it was on already', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }

    queue = [[{ ...row, enabled: true }]]

    expect(await setFlowEnabled(3, 7, { enabled: true, checkedGraph: graph })).toEqual({ ...row, enabled: true })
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
      sql: WATCHED_SINCE_ON_SQL,
      params: [true, updatedAt],
      typings: expect.anything(),
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: `(${OWNED_FLOW_SQL} and "flows"."graph" = $3)`,
      params: [3, 7, JSON.stringify(graph)],
    })
  })

  it('forgets where the checks were when turning off, and moves the watch mark only when the flow was on', async () => {
    const graph = { blocks: [], lines: [] }
    const row = { id: 3, name: FLOW_NAME, enabled: false, graph }

    queue = [[row]]

    await setFlowEnabled(3, 7, { enabled: false, checkedGraph: null })

    const { triggerCheckedAt, watchedSince, updatedAt } = calls[0].steps.set

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(triggerCheckedAt).toBeNull()
    expect(new PgDialect().sqlToQuery(watchedSince)).toMatchObject({
      sql: WATCHED_SINCE_ON_SQL,
      params: [false, updatedAt],
    })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: OWNED_FLOW_SQL,
      params: [3, 7],
    })
  })
})

describe('deleteFlow', () => {
  it('deletes the flow only when the user owns it, and says whether it did', async () => {
    queue = [[{ id: 3 }], []]

    expect(await deleteFlow(3, 7)).toBe(true)
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: OWNED_FLOW_SQL,
      params: [3, 7],
    })
    expect(await deleteFlow(3, 8)).toBe(false)
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: OWNED_FLOW_SQL,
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
      name: FLOW_NAME,
      graph: { blocks: [], lines: [] },
      triggerCheckedAt: null,
      watchedSince: new Date('2026-12-20T18:00:00Z'),
    }

    queue = [[row]]

    expect(await listEnabledFlows()).toEqual([row])
    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(Object.keys(calls[0].columns)).toEqual(['id', 'userId', 'name', 'graph', 'triggerCheckedAt', 'watchedSince'])
  })
})

describe('findEnabledFlow', () => {
  it('reads the flow as it is now while it is still on, or null once it is off or gone', async () => {
    const row = {
      id: 3,
      userId: 7,
      name: FLOW_NAME,
      graph: { blocks: [], lines: [] },
      triggerCheckedAt: null,
      watchedSince: new Date('2026-12-20T18:00:00Z'),
    }

    queue = [[row], []]

    expect(await findEnabledFlow(3)).toEqual(row)
    expect(Object.keys(calls[0].columns)).toEqual(['id', 'userId', 'name', 'graph', 'triggerCheckedAt', 'watchedSince'])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flows"."id" = $1 and "flows"."enabled" = $2)',
      params: [3, true],
    })
    expect(await findEnabledFlow(4)).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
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
      sql: CHECKED_AT_UNCHANGED_SQL,
      params: [3, readAt.toISOString()],
    })
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: CHECKED_AT_UNCHANGED_SQL,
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
      sql: CHECKED_AT_UNCHANGED_SQL,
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
    const graph = { blocks: [], lines: [] }

    queue = [[{ id: 3, userId: 7, graph }], []]

    expect(await findFlowToRun(3)).toEqual({ id: 3, userId: 7, graph })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: FLOW_ID_SQL,
      params: [3],
    })
    expect(await findFlowToRun(4)).toBeNull()
    expect(new PgDialect().sqlToQuery(calls[1].steps.where)).toMatchObject({
      sql: FLOW_ID_SQL,
      params: [4],
    })
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
  })
})
