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
    onConflictDoNothing: () => chain,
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

const { createFlowAsks, takeFlowAnswers } = await import('./flow-asks.js')

const ASK = { id: 21, runId: 11, userId: 9, kind: 'approval', title: 'You say yes', text: 'Send it?' }

beforeEach(() => {
  queue = []
  calls = []
})

describe('createFlowAsks', () => {
  it('stores the asks and returns only the new ones', async () => {
    queue = [[ASK]]

    expect(await createFlowAsks([{ runId: 11, interruptId: 'i1' }])).toEqual([ASK])
    expect(calls[0].steps.values).toEqual([{ runId: 11, interruptId: 'i1' }])
  })
})

describe('takeFlowAnswers', () => {
  it('marks the answers of a run as used and returns them by interrupt', async () => {
    queue = [[{ interruptId: 'i1', answer: { port: 'yes' } }]]

    expect(await takeFlowAnswers(11)).toEqual({ i1: { port: 'yes' } })
    expect(calls[0].steps.set).toEqual({ resumedAt: expect.any(Date) })
  })
})
