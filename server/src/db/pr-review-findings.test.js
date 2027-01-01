import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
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
    set: record('set'),
    values: record('values'),
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  delete: table => makeChain('delete', table),
  update: table => makeChain('update', table),
  insert: table => makeChain('insert', table),
  transaction: work => work(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { saveCheckedFixes, saveReviewFindings } = await import('./pr-review-findings.js')
const { prReviewFindings } = await import('./schema.js')

const DIALECT = new PgDialect()
const RUN = { id: 40, attempt: 2 }
const HEAD_SHA = '8c1f2ab94d0e7a61c35b2f08e9d4a7c1b6e3f520'
const CHECKED_AT = new Date('2027-01-01T10:00:00Z')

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

describe('saveCheckedFixes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(CHECKED_AT)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('saves on the finding of each thread the commit where the review saw it fixed, keeping the first one it saved', async () => {
    await saveCheckedFixes(
      [
        { ref: 'T1', id: 'PRRT_one', commentId: 4224005529, body: 'Crashes on empty.' },
        { ref: 'T2', id: 'PRRT_two', commentId: 4224005530, body: 'Wrong label.' },
      ],
      { headSha: HEAD_SHA }
    )

    const [update] = callsOf('update')
    const set = Object.fromEntries(
      Object.entries(update.steps.set).map(([field, fragment]) => {
        const { sql, params } = DIALECT.sqlToQuery(fragment)

        return [field, { sql, params }]
      })
    )
    const where = DIALECT.sqlToQuery(update.steps.where)

    expect(callsOf('update')).toHaveLength(1)
    expect(update.table).toBe(prReviewFindings)
    expect(set.fixedCheckedSha).toEqual({
      sql: 'coalesce("pr_review_findings"."fixed_checked_sha", $1)',
      params: [HEAD_SHA],
    })
    expect(set.fixedCheckedAt).toEqual({
      sql: 'coalesce("pr_review_findings"."fixed_checked_at", $1)',
      params: [CHECKED_AT],
    })
    expect(where.sql).toBe(
      '("pr_review_findings"."github_thread_id" in ($1, $2) or "pr_review_findings"."github_comment_id" in ($3, $4))'
    )
    expect(where.params).toEqual(['PRRT_one', 'PRRT_two', '4224005529', '4224005530'])
  })

  it('writes nothing when no thread was fixed', async () => {
    await saveCheckedFixes([], { headSha: HEAD_SHA })

    expect(calls).toEqual([])
  })
})
