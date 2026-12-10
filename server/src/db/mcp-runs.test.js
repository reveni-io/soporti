import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
  lt: (col, val) => ({ op: 'lt', col, val }),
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
    limit: () => chain,
    set: value => {
      call.steps.set = value
      return chain
    },
    values: value => {
      call.steps.values = value
      return chain
    },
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

const { mcpRuns } = await import('./schema.js')
const { createMcpRun, settleMcpRun, getMcpRun, deleteMcpRunsCreatedBefore } = await import('./mcp-runs.js')

beforeEach(() => {
  queue = []
  calls = []
})

describe('createMcpRun', () => {
  it('inserts the run as running for its owner', async () => {
    await createMcpRun({ id: 'run-1', owner: '7:' })

    expect(calls[0].op).toBe('insert')
    expect(calls[0].steps.values).toEqual({ id: 'run-1', owner: '7:', status: 'running' })
  })
})

describe('settleMcpRun', () => {
  it('stores the outcome and stamps the settle time', async () => {
    await settleMcpRun('run-1', { status: 'done', answer: 'The answer' })

    expect(calls[0].steps.set).toMatchObject({ status: 'done', answer: 'The answer' })
    expect(calls[0].steps.set.settledAt).toBeInstanceOf(Date)
    expect(calls[0].steps.where).toEqual({ op: 'eq', col: mcpRuns.id, val: 'run-1' })
  })

  it('stores no answer for a failed run', async () => {
    await settleMcpRun('run-1', { status: 'failed' })

    expect(calls[0].steps.set).toMatchObject({ status: 'failed', answer: null })
  })
})

describe('getMcpRun', () => {
  it('returns the run scoped to its owner', async () => {
    const row = { status: 'done', answer: 'ok', createdAt: new Date(), settledAt: new Date() }
    queue = [[row]]

    expect(await getMcpRun('run-1', '7:')).toEqual(row)
    expect(calls[0].steps.where).toEqual({
      op: 'and',
      preds: [
        { op: 'eq', col: mcpRuns.id, val: 'run-1' },
        { op: 'eq', col: mcpRuns.owner, val: '7:' },
      ],
    })
  })

  it('returns null when the run does not exist or belongs to someone else', async () => {
    queue = [[]]

    expect(await getMcpRun('run-1', '7:')).toBeNull()
  })
})

describe('deleteMcpRunsCreatedBefore', () => {
  it('deletes the runs older than the cutoff', async () => {
    const cutoff = new Date('2026-12-10T10:00:00Z')

    await deleteMcpRunsCreatedBefore(cutoff)

    expect(calls[0].op).toBe('delete')
    expect(calls[0].steps.where).toEqual({ op: 'lt', col: mcpRuns.createdAt, val: cutoff })
  })
})
