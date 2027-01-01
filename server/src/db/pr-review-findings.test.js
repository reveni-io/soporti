import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let results = []
let calls = []

function makeChain(op, table) {
  const call = { op, table, steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }

  const chain = {
    from: record('from'),
    where: record('where'),
    for: record('for'),
    values: record('values'),
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  delete: table => makeChain('delete', table),
  insert: table => makeChain('insert', table),
  transaction: work => work(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { saveReviewFindings } = await import('./pr-review-findings.js')
const { prReviewFindings } = await import('./schema.js')

const DIALECT = new PgDialect()
const RUN = { id: 40, attempt: 2 }

function finding(overrides = {}) {
  return { title: 'The total ignores the discount.', placement: 'thread', ...overrides }
}

function boundValues(call) {
  return DIALECT.sqlToQuery(call.steps.where).params
}

function callsOf(op) {
  return calls.filter(call => call.op === op)
}

beforeEach(() => {
  results = []
  calls = []
})

describe('saveReviewFindings', () => {
  it('locks the running attempt and replaces whatever findings it had, so a resumed review never saves them twice', async () => {
    results = [[{ id: 40 }]]

    await saveReviewFindings(RUN, [finding(), finding({ title: 'Nit.', placement: 'nitpick' })])

    const [lock] = callsOf('select')
    const [cleared] = callsOf('delete')
    const [inserted] = callsOf('insert')

    expect(boundValues(lock)).toEqual([40, 'running', 2])
    expect(lock.steps.for).toBe('update')
    expect(cleared.table).toBe(prReviewFindings)
    expect(boundValues(cleared)).toEqual([40])
    expect(inserted.steps.values).toEqual([
      { reviewId: 40, title: 'The total ignores the discount.', placement: 'thread' },
      { reviewId: 40, title: 'Nit.', placement: 'nitpick' },
    ])
  })

  it('writes nothing when the attempt is no longer the running one, so a late write never replaces a newer one', async () => {
    results = [[]]

    await saveReviewFindings(RUN, [finding()])

    expect(callsOf('delete')).toEqual([])
    expect(callsOf('insert')).toEqual([])
  })

  it('clears what an interrupted attempt saved when the review found nothing', async () => {
    results = [[{ id: 40 }]]

    await saveReviewFindings(RUN, [])

    expect(callsOf('delete')).toHaveLength(1)
    expect(boundValues(callsOf('delete')[0])).toEqual([40])
    expect(callsOf('insert')).toEqual([])
  })
})
