import { describe, it, expect, vi, beforeEach } from 'vitest'

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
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
    as: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }
  return chain
}

vi.mock('./index.js', () => ({
  getDb: () => ({
    select: () => makeChain('select'),
    selectDistinctOn: () => makeChain('select'),
    insert: () => makeChain('insert'),
    update: () => makeChain('update'),
  }),
}))

const {
  createFlowRun,
  finishFlowRun,
  listFlowRuns,
  listLastFlowRuns,
  waitFlowRun,
  claimAnsweredFlowRun,
  listInterruptedFlowRuns,
  listWaitingFlowRunIds,
  getFlowRun,
  stopWaitingFlowTests,
} = await import('./flow-runs.js')

const TRIGGER = { id: '48213' }
const ROW = { id: 11, flowId: 3, status: 'running', trigger: TRIGGER }
const GRAPH = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }

beforeEach(() => {
  queue = []
  calls = []
})

describe('createFlowRun', () => {
  it('inserts the run of the flow', async () => {
    queue = [[ROW]]

    expect(await createFlowRun(3, { status: 'running', trigger: TRIGGER, graph: GRAPH })).toEqual(ROW)
    expect(calls[0].steps.values).toEqual({
      flowId: 3,
      status: 'running',
      trigger: TRIGGER,
      graph: GRAPH,
      isTest: false,
    })
  })

  it('marks a test run', async () => {
    queue = [[ROW]]

    await createFlowRun(3, { status: 'running', trigger: TRIGGER, graph: GRAPH, isTest: true })

    expect(calls[0].steps.values).toEqual({
      flowId: 3,
      status: 'running',
      trigger: TRIGGER,
      graph: GRAPH,
      isTest: true,
    })
  })
})

describe('finishFlowRun', () => {
  it('stores how the run ended and when', async () => {
    await finishFlowRun(11, { status: 'done', steps: [], error: null })

    expect(calls[0].steps.set).toEqual({ status: 'done', steps: [], error: null, finishedAt: expect.any(Date) })
  })

  it('keeps the steps already stored when the end brings none', async () => {
    await finishFlowRun(11, { status: 'failed', error: 'Recursion limit reached' })

    expect(calls[0].steps.set).toEqual({
      status: 'failed',
      error: 'Recursion limit reached',
      finishedAt: expect.any(Date),
    })
  })
})

describe('listFlowRuns', () => {
  it('returns the runs from the DB, each with the blocks it waits on', async () => {
    const waiting = { ...ROW, id: 12, status: 'waiting' }
    queue = [[ROW, waiting], [{ runId: 12, blockId: 'q' }]]

    expect(await listFlowRuns(3, 7)).toEqual([
      { ...ROW, waitingAt: [] },
      { ...waiting, waitingAt: ['q'] },
    ])
  })

  it('gives a run no blocks to wait on when it does not wait', async () => {
    queue = [[ROW]]

    expect(await listFlowRuns(3, 7)).toEqual([{ ...ROW, waitingAt: [] }])
  })
})

describe('listLastFlowRuns', () => {
  it('names the block each last run got to, and the open ask it waits on', async () => {
    const startedAt = new Date('2026-12-21T09:00:00Z')
    queue = [
      [
        {
          id: 11,
          flowId: 3,
          status: 'waiting',
          error: null,
          steps: [{ blockId: 'a' }, { blockId: 'c' }],
          startedAt,
          askId: 8,
          askKind: 'approval',
        },
        { id: 12, flowId: 4, status: 'running', error: null, steps: null, startedAt, askId: null, askKind: null },
      ],
    ]

    expect(await listLastFlowRuns(7)).toEqual([
      { id: 11, flowId: 3, status: 'waiting', error: null, blockId: 'c', startedAt, askId: 8, askKind: 'approval' },
      { id: 12, flowId: 4, status: 'running', error: null, blockId: null, startedAt, askId: null, askKind: null },
    ])
  })
})

describe('waitFlowRun', () => {
  it('marks the run as waiting and keeps the steps so far', async () => {
    await waitFlowRun(11, { steps: [{ blockId: 'a' }] })

    expect(calls[0].steps.set).toEqual({ status: 'waiting', steps: [{ blockId: 'a' }] })
  })
})

describe('claimAnsweredFlowRun', () => {
  it('takes a waiting run with an answer to go on with', async () => {
    queue = [[ROW]]

    expect(await claimAnsweredFlowRun(11)).toEqual(ROW)
    expect(calls.find(call => call.op === 'update').steps.set).toEqual({ status: 'running' })
  })

  it('returns null when another process took it or nobody answered', async () => {
    queue = [[]]

    expect(await claimAnsweredFlowRun(11)).toBeNull()
  })
})

describe('listInterruptedFlowRuns', () => {
  it('returns the runs still marked as running', async () => {
    queue = [[ROW]]

    expect(await listInterruptedFlowRuns()).toEqual([ROW])
  })
})

describe('listWaitingFlowRunIds', () => {
  it('returns the ids of the runs of the flow waiting for an answer', async () => {
    queue = [[{ id: 11 }, { id: 12 }]]

    expect(await listWaitingFlowRunIds(3, 1)).toEqual([11, 12])
  })
})

describe('getFlowRun', () => {
  it('returns the test run of the flow, or null when there is none', async () => {
    queue = [[{ ...ROW, isTest: true }], []]

    expect(await getFlowRun(11, { flowId: 3, userId: 1, isTest: true })).toEqual({ ...ROW, isTest: true })
    expect(await getFlowRun(12, { flowId: 3, userId: 1, isTest: true })).toBeNull()
  })
})

describe('stopWaitingFlowTests', () => {
  it('stops the tests of the flow waiting for an answer and returns their ids', async () => {
    queue = [[{ id: 11 }]]

    expect(await stopWaitingFlowTests(3, 1)).toEqual([11])
    expect(calls[1].steps.set).toEqual({
      status: 'stopped',
      error: 'You stopped the test.',
      finishedAt: expect.any(Date),
    })
  })
})
