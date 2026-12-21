import { describe, it, expect, vi, beforeEach } from 'vitest'

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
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
  }),
}))

const { createFlowRun, finishFlowRun, listFlowRuns, failInterruptedFlowRuns } = await import('./flow-runs.js')

const TRIGGER = { id: '48213' }
const ROW = { id: 11, flowId: 3, status: 'running', trigger: TRIGGER }

beforeEach(() => {
  queue = []
  calls = []
})

describe('createFlowRun', () => {
  it('inserts the run of the flow', async () => {
    queue = [[ROW]]

    expect(await createFlowRun(3, { status: 'running', trigger: TRIGGER })).toEqual(ROW)
    expect(calls[0].steps.values).toEqual({ flowId: 3, status: 'running', trigger: TRIGGER })
  })
})

describe('finishFlowRun', () => {
  it('stores how the run ended and when', async () => {
    await finishFlowRun(11, { status: 'done', steps: [], error: null })

    expect(calls[0].steps.set).toEqual({ status: 'done', steps: [], error: null, finishedAt: expect.any(Date) })
  })
})

describe('listFlowRuns', () => {
  it('returns the runs from the DB', async () => {
    queue = [[ROW]]

    expect(await listFlowRuns(3, 7)).toEqual([ROW])
  })
})

describe('failInterruptedFlowRuns', () => {
  it('fails the runs still marked as running and counts them', async () => {
    queue = [[{ id: 11 }, { id: 12 }]]

    expect(await failInterruptedFlowRuns()).toBe(2)
    expect(calls[0].steps.set).toEqual({
      status: 'failed',
      error: 'The server restarted while this run was going.',
      finishedAt: expect.any(Date),
    })
  })
})
