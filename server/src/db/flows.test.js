import { describe, it, expect, vi, beforeEach } from 'vitest'

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    where: () => chain,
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

vi.mock('./index.js', () => ({
  getDb: () => ({
    select: () => makeChain('select'),
    insert: () => makeChain('insert'),
    update: () => makeChain('update'),
    delete: () => makeChain('delete'),
  }),
}))

const {
  listFlows,
  getFlow,
  createFlow,
  updateFlow,
  setFlowEnabled,
  deleteFlow,
  listEnabledFlows,
  setFlowCheckedAt,
  findFlowToRun,
} = await import('./flows.js')

const GRAPH = { blocks: [], lines: [] }
const ROW = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: GRAPH }

beforeEach(() => {
  queue = []
  calls = []
})

describe('listFlows', () => {
  it('returns the rows from the DB', async () => {
    queue = [[ROW]]

    expect(await listFlows(7)).toEqual([ROW])
  })
})

describe('getFlow', () => {
  it('returns the row when found', async () => {
    queue = [[ROW]]

    expect(await getFlow(3, 7)).toEqual(ROW)
  })
})

describe('createFlow', () => {
  it('inserts the flow for its owner', async () => {
    queue = [[ROW]]

    expect(await createFlow(7, { name: ROW.name, graph: GRAPH })).toEqual(ROW)
    expect(calls[0].steps.values).toEqual({ userId: 7, name: ROW.name, graph: GRAPH })
  })
})

describe('updateFlow', () => {
  it('saves the flow and leaves it on or off when it can run', async () => {
    queue = [[ROW]]

    expect(await updateFlow(3, 7, { name: ROW.name, graph: GRAPH, isReady: true })).toEqual(ROW)
    expect(calls[0].steps.set).toEqual({ name: ROW.name, graph: GRAPH, updatedAt: expect.any(Date) })
  })

  it('turns the flow off when it cannot run', async () => {
    queue = [[ROW]]

    await updateFlow(3, 7, { name: ROW.name, graph: GRAPH, isReady: false })

    expect(calls[0].steps.set).toEqual({ name: ROW.name, graph: GRAPH, enabled: false, updatedAt: expect.any(Date) })
  })
})

describe('setFlowEnabled', () => {
  it('turns the flow on and starts looking for what starts it from now', async () => {
    queue = [[{ ...ROW, enabled: true }]]

    expect(await setFlowEnabled(3, 7, true)).toEqual({ ...ROW, enabled: true })
    expect(calls[0].steps.set).toEqual({
      enabled: true,
      triggerCheckedAt: expect.any(Date),
      updatedAt: expect.any(Date),
    })
  })
})

describe('deleteFlow', () => {
  it('returns true when a row was deleted', async () => {
    queue = [[{ id: 3 }]]

    expect(await deleteFlow(3, 7)).toBe(true)
  })
})

describe('listEnabledFlows', () => {
  it('returns the rows from the DB', async () => {
    const row = { id: 3, userId: 7, graph: GRAPH, triggerCheckedAt: null, updatedAt: new Date('2026-12-20T18:00:00Z') }
    queue = [[row]]

    expect(await listEnabledFlows()).toEqual([row])
  })
})

describe('setFlowCheckedAt', () => {
  it('stores up to when the flow has checked what starts it', async () => {
    const checkedAt = new Date('2026-12-21T09:00:00Z')

    await setFlowCheckedAt(3, checkedAt)

    expect(calls[0].steps.set).toEqual({ triggerCheckedAt: checkedAt })
  })
})

describe('findFlowToRun', () => {
  it('returns the flow with its owner, or null when it is gone', async () => {
    queue = [[{ id: 3, userId: 7, graph: GRAPH }], []]

    expect(await findFlowToRun(3)).toEqual({ id: 3, userId: 7, graph: GRAPH })
    expect(await findFlowToRun(4)).toBeNull()
  })
})
