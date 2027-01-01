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
    set: record('set'),
    values: record('values'),
    where: record('where'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { recordReviewRequest, updateRunningReview } = await import('./pr-reviews.js')
const { prReviews } = await import('./schema.js')

const NOW = new Date('2026-12-31T10:00:00Z')
const DIALECT = new PgDialect()
const REQUEST = {
  kind: 'review_requested',
  repoFullName: 'acme/shop',
  prNumber: 12,
  title: 'Keep the cart scroll',
  requestedBy: 'priya',
}

function boundValues(call) {
  return DIALECT.sqlToQuery(call.steps.where).params
}

function updatesOf(table) {
  return calls.filter(call => call.op === 'update' && call.table === table)
}

beforeEach(() => {
  results = []
  calls = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('recordReviewRequest', () => {
  it('reuses one waiting review and cancels any other left behind, so none stays queued without a job', async () => {
    results = [[], [{ id: 12 }]]

    const id = await recordReviewRequest(handle, REQUEST, { waitingReviewIds: [12, 13], runningReviewIds: [11] })

    const [cancelled, reused] = updatesOf(prReviews)

    expect(id).toBe(12)
    expect(boundValues(cancelled)).toEqual([11, 13, 'queued', 'running'])
    expect(cancelled.steps.set).toMatchObject({ status: 'cancelled', reason: 'superseded' })
    expect(reused.steps.set).toEqual({
      kind: 'review_requested',
      requestedBy: 'priya',
      requestedAt: NOW,
      updatedAt: NOW,
    })
  })

  it('records who asked as unknown when the request does not say', async () => {
    results = [[{ id: 30 }], [{ id: 40 }]]

    await recordReviewRequest(
      handle,
      { ...REQUEST, requestedBy: undefined },
      { waitingReviewIds: [], runningReviewIds: [] }
    )

    const insert = calls.find(call => call.op === 'insert' && call.table === prReviews)

    expect(insert.steps.values.requestedBy).toBeNull()
  })
})

describe('updateRunningReview', () => {
  it('writes only while the review is running on the same attempt, so a late write never revives or overwrites it', async () => {
    await updateRunningReview({ id: 40, attempt: 2 }, { status: 'done', finishedAt: NOW })

    const [update] = updatesOf(prReviews)

    expect(update.steps.set).toEqual({ status: 'done', finishedAt: NOW, updatedAt: NOW })
    expect(boundValues(update)).toEqual([40, 'running', 2])
    expect(DIALECT.sqlToQuery(update.steps.where).sql).toBe(
      '("pr_reviews"."id" = $1 and "pr_reviews"."status" = $2 and "pr_reviews"."attempt" = $3)'
    )
  })
})
