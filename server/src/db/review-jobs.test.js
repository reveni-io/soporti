import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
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
    from: source => {
      call.table = source

      return chain
    },
    where: record('where'),
    set: record('set'),
    values: record('values'),
    for: record('for'),
    orderBy: () => chain,
    limit: () => chain,
    onConflictDoNothing: () => chain,
    onConflictDoUpdate: record('onConflictDoUpdate'),
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])

      return promise.then(resolve, reject)
    },
  }

  return chain
}

const handle = {
  execute: statement => {
    calls.push({ op: 'execute', steps: { statement } })

    return Promise.resolve()
  },
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
  delete: table => makeChain('delete', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const db = await import('./review-jobs.js')
const { prReviews, reviewJobs, reviewedPullRequests } = await import('./schema.js')

const NOW = new Date('2026-12-31T10:00:00Z')
const LATER = new Date('2026-12-31T10:02:00Z')
const DIALECT = new PgDialect()
const PUSH = {
  kind: 'synchronize',
  repoFullName: 'acme/app',
  prNumber: 7,
  title: 'Split the order export',
  requestedBy: 'dana',
  dedupeKey: 'acme/app#7@b2',
  supersedeKey: 'acme/app#7',
  delayMs: 120_000,
}
const MENTION = { kind: 'mention', dedupeKey: 'acme/app#7@mention-5' }
const NEW_REVIEW_RESULTS = [[{ id: 30 }], [{ id: 40 }], []]

function callsOf(op, table) {
  return calls.filter(call => call.op === op && (!table || call.table === table))
}

function boundValues(call) {
  return DIALECT.sqlToQuery(call.steps.where).params
}

function lockedKeys() {
  return callsOf('execute').map(call => DIALECT.sqlToQuery(call.steps.statement).params)
}

beforeEach(() => {
  queue = []
  calls = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('saveReviewJob', () => {
  it('stores a new job to start once its delay is over', async () => {
    queue = [[], [{ id: 9 }], ...NEW_REVIEW_RESULTS]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: true, superseded: false, replacedIds: [] })
    expect(callsOf('delete')).toHaveLength(0)
    expect(callsOf('insert', reviewJobs)).toHaveLength(1)
    expect(callsOf('insert', reviewJobs)[0].steps.values).toEqual({
      dedupeKey: 'acme/app#7@b2',
      supersedeKey: 'acme/app#7',
      job: PUSH,
      status: 'queued',
      notBefore: LATER,
    })
  })

  it('records the pull request and a queued review with who asked and how, linked to the job', async () => {
    queue = [[], [{ id: 9 }], ...NEW_REVIEW_RESULTS]

    await db.saveReviewJob(PUSH)

    expect(callsOf('insert', reviewedPullRequests)).toHaveLength(1)
    expect(callsOf('insert', reviewedPullRequests)[0].steps.values).toEqual({
      repoFullName: 'acme/app',
      prNumber: 7,
      title: 'Split the order export',
    })
    expect(callsOf('insert', prReviews)).toHaveLength(1)
    expect(callsOf('insert', prReviews)[0].steps.values).toEqual({
      kind: 'synchronize',
      requestedBy: 'dana',
      requestedAt: NOW,
      updatedAt: NOW,
      pullRequestId: 30,
      status: 'queued',
    })
    expect(callsOf('update', reviewJobs)).toHaveLength(1)
    expect(callsOf('update', reviewJobs)[0].steps.set).toEqual({ reviewId: 40 })
    expect(boundValues(callsOf('update', reviewJobs)[0])).toEqual([9])
  })

  it('keeps the stored title when the request does not carry one', async () => {
    queue = [[], [{ id: 9 }], ...NEW_REVIEW_RESULTS]

    await db.saveReviewJob({ ...PUSH, kind: 'mention_command', title: '' })

    const [upsert] = callsOf('insert', reviewedPullRequests)

    expect(upsert.steps.values.title).toBe('')
    expect(DIALECT.sqlToQuery(upsert.steps.onConflictDoUpdate.set.title).sql).toContain("nullif(excluded.title, '')")
  })

  it('redacts secrets from the title before storing it', async () => {
    queue = [[], [{ id: 9 }], ...NEW_REVIEW_RESULTS]

    await db.saveReviewJob({ ...PUSH, title: 'Rotate ghp_abcdefghijklmnopqrstuvwxyz0123' })

    expect(callsOf('insert', reviewedPullRequests)[0].steps.values.title).toBe('Rotate [redacted]')
  })

  it('stores a job without a delay or a supersede key to start right away', async () => {
    queue = [[], [{ id: 9 }]]

    await db.saveReviewJob(MENTION)

    expect(callsOf('select')).toHaveLength(1)
    expect(boundValues(callsOf('select')[0])).toEqual(['acme/app#7@mention-5'])
    expect(callsOf('insert')).toHaveLength(1)
    expect(callsOf('insert')[0].steps.values).toMatchObject({ supersedeKey: null, notBefore: NOW })
  })

  it('records no review for a mention', async () => {
    queue = [[], [{ id: 9 }]]

    await db.saveReviewJob(MENTION)

    expect(callsOf('insert', prReviews)).toHaveLength(0)
    expect(callsOf('insert', reviewedPullRequests)).toHaveLength(0)
    expect(callsOf('update')).toHaveLength(0)
  })

  it('locks the PR before reading its jobs, so two pushes at once keep only the newer one', async () => {
    queue = [[], [{ id: 9 }], ...NEW_REVIEW_RESULTS]

    await db.saveReviewJob(PUSH)

    expect(calls.slice(0, 2).map(call => call.op)).toEqual(['execute', 'select'])
    expect(lockedKeys()).toEqual([[72_043, 'acme/app#7']])
  })

  it('locks on the job itself when it has no PR to supersede', async () => {
    queue = [[], [{ id: 9 }]]

    await db.saveReviewJob(MENTION)

    expect(lockedKeys()).toEqual([[72_043, 'acme/app#7@mention-5']])
  })

  it.each([
    ['running', 'running', NOW],
    ['queued and due', 'queued', NOW],
  ])('rejects a job whose twin is %s', async (_label, status, notBefore) => {
    queue = [[{ id: 4, dedupeKey: 'acme/app#7@b2', status, notBefore, reviewId: 12 }]]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: false, reason: 'in-flight' })
    expect(callsOf('insert')).toHaveLength(0)
    expect(callsOf('update')).toHaveLength(0)
  })

  it('replaces a twin that is still waiting out its delay and reuses its review for the new request', async () => {
    queue = [
      [{ id: 4, dedupeKey: 'acme/app#7@b2', status: 'queued', notBefore: LATER, reviewId: 12 }],
      [],
      [{ id: 9 }],
      [{ id: 12 }],
      [],
    ]

    expect(await db.saveReviewJob({ ...PUSH, kind: 'labeled', requestedBy: 'lee', delayMs: 0 })).toEqual({
      accepted: true,
      superseded: true,
      replacedIds: [4],
    })
    expect(callsOf('insert', prReviews)).toHaveLength(0)
    expect(callsOf('update', prReviews)).toHaveLength(1)
    expect(callsOf('update', prReviews)[0].steps.set).toEqual({
      kind: 'labeled',
      requestedBy: 'lee',
      requestedAt: NOW,
      updatedAt: NOW,
    })
    expect(boundValues(callsOf('update', prReviews)[0])).toEqual([12, 'queued'])
    expect(callsOf('update', reviewJobs)[0].steps.set).toEqual({ reviewId: 12 })
  })

  it('opens a new review when the waiting one it meant to reuse has just ended', async () => {
    queue = [
      [{ id: 4, dedupeKey: 'acme/app#7@a1', status: 'queued', notBefore: NOW, reviewId: 12 }],
      [],
      [{ id: 9 }],
      [],
      ...NEW_REVIEW_RESULTS,
    ]

    await db.saveReviewJob(PUSH)

    expect(callsOf('insert', prReviews)).toHaveLength(1)
    expect(callsOf('update', reviewJobs)[0].steps.set).toEqual({ reviewId: 40 })
  })

  it('deletes every older job of the same PR, the running one included, and cancels the running review', async () => {
    queue = [
      [
        { id: 2, dedupeKey: 'acme/app#7@a1', status: 'running', notBefore: NOW, reviewId: 11 },
        { id: 3, dedupeKey: 'acme/app#7@a0', status: 'queued', notBefore: LATER, reviewId: 12 },
      ],
      [],
      [{ id: 9 }],
      [],
      [{ id: 12 }],
      [],
    ]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: true, superseded: true, replacedIds: [2, 3] })
    expect(boundValues(callsOf('select')[0])).toEqual(['acme/app#7@b2', 'acme/app#7'])
    expect(boundValues(callsOf('delete')[0])).toEqual([2, 3])

    const [cancelled, reused] = callsOf('update', prReviews)

    expect(cancelled.steps.set).toEqual({ status: 'cancelled', reason: 'superseded', finishedAt: NOW, updatedAt: NOW })
    expect(boundValues(cancelled)).toEqual([11, 'queued', 'running'])
    expect(boundValues(reused)).toEqual([12, 'queued'])
    expect(callsOf('insert', prReviews)).toHaveLength(0)
  })

  it('cancels the review of a running job it replaces and opens a new one', async () => {
    queue = [
      [{ id: 2, dedupeKey: 'acme/app#7@a1', status: 'running', notBefore: NOW, reviewId: 11 }],
      [],
      [{ id: 9 }],
      [],
      ...NEW_REVIEW_RESULTS,
    ]

    await db.saveReviewJob(PUSH)

    expect(callsOf('update', prReviews)[0].steps.set).toMatchObject({ status: 'cancelled', reason: 'superseded' })
    expect(callsOf('insert', prReviews)).toHaveLength(1)
    expect(callsOf('update', reviewJobs)[0].steps.set).toEqual({ reviewId: 40 })
  })

  it('replaces the jobs queued before reviews were recorded without touching any review', async () => {
    queue = [
      [{ id: 2, dedupeKey: 'acme/app#7@a1', status: 'running', notBefore: NOW, reviewId: null }],
      [],
      [{ id: 9 }],
      ...NEW_REVIEW_RESULTS,
    ]

    await db.saveReviewJob(PUSH)

    expect(callsOf('update', prReviews)).toHaveLength(0)
    expect(callsOf('insert', prReviews)).toHaveLength(1)
  })

  it('rejects the job when another delivery stored the same one first, recording no review', async () => {
    queue = [[], []]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: false, reason: 'in-flight' })
    expect(callsOf('insert', prReviews)).toHaveLength(0)
  })
})

describe('claimNextReviewJob', () => {
  it('returns null when no job is due', async () => {
    queue = [[]]

    expect(await db.claimNextReviewJob([])).toBeNull()
    expect(callsOf('update')).toHaveLength(0)
  })

  it('marks the next due job and its review as running, on the next attempt of that review', async () => {
    queue = [[{ id: 9 }], [{ id: 9, job: PUSH, reviewId: 40 }], [{ id: 40, attempt: 2 }]]

    expect(await db.claimNextReviewJob([])).toEqual({ id: 9, job: PUSH, review: { id: 40, attempt: 2 } })

    expect(callsOf('select')).toHaveLength(1)

    const [select] = callsOf('select')
    const [update] = callsOf('update', reviewJobs)
    const [started] = callsOf('update', prReviews)

    expect(boundValues(select)).toEqual(['queued', NOW.toISOString()])
    expect(select.steps.for).toBe('update')
    expect(update.steps.set).toMatchObject({ status: 'running', startedAt: NOW })
    expect(boundValues(update)).toEqual([9])
    expect(started.steps.set).toMatchObject({
      status: 'running',
      startedAt: NOW,
      step: null,
      steps: [],
      passes: [],
      checksDone: 0,
      checksTotal: 0,
      updatedAt: NOW,
    })
    expect(DIALECT.sqlToQuery(started.steps.set.attempt).sql).toBe('"pr_reviews"."attempt" + 1')
    expect(boundValues(started)).toEqual([40, 'queued'])
  })

  it('runs the job without recording anything when its review is no longer queued', async () => {
    queue = [[{ id: 9 }], [{ id: 9, job: PUSH, reviewId: 40 }], []]

    expect(await db.claimNextReviewJob([])).toEqual({ id: 9, job: PUSH, review: null })
  })

  it('claims a job queued before reviews were recorded without a review', async () => {
    queue = [[{ id: 9 }], [{ id: 9, job: PUSH, reviewId: null }]]

    expect(await db.claimNextReviewJob([])).toEqual({ id: 9, job: PUSH, review: null })
    expect(callsOf('update', prReviews)).toHaveLength(0)
  })

  it('skips the PRs that already have a review running', async () => {
    queue = [[]]

    await db.claimNextReviewJob(['acme/app#7', 'acme/app#8'])

    expect(boundValues(callsOf('select')[0])).toEqual(['queued', NOW.toISOString(), 'acme/app#7', 'acme/app#8'])
  })
})

describe('requeueInterruptedReviewJobs', () => {
  it('drops the jobs interrupted too many times and queues the rest again', async () => {
    queue = [
      [{ job: PUSH, reviewId: null }],
      [
        { id: 2, reviewId: null },
        { id: 3, reviewId: null },
      ],
    ]

    expect(await db.requeueInterruptedReviewJobs(3)).toEqual({ abandoned: [PUSH], requeued: 2 })

    expect(callsOf('delete')).toHaveLength(1)
    expect(callsOf('update')).toHaveLength(1)

    const [dropped] = callsOf('delete')
    const [requeued] = callsOf('update')

    expect(boundValues(dropped)).toEqual(['running', 3])
    expect(requeued.steps.set).toEqual({ status: 'queued', startedAt: null })
    expect(boundValues(requeued)).toEqual(['running'])
  })

  it('queues a cut review again with one more restart, and fails the one cut for the third time', async () => {
    queue = [
      [{ job: PUSH, reviewId: 41 }],
      [
        { id: 2, reviewId: 40 },
        { id: 3, reviewId: null },
      ],
      [],
      [],
    ]

    await db.requeueInterruptedReviewJobs(3)

    const [requeued, failed] = callsOf('update', prReviews)

    expect(requeued.steps.set).toMatchObject({ status: 'queued', startedAt: null, updatedAt: NOW })
    expect(DIALECT.sqlToQuery(requeued.steps.set.restarts).sql).toBe('"pr_reviews"."restarts" + 1')
    expect(boundValues(requeued)).toEqual([40, 'running'])
    expect(failed.steps.set).toMatchObject({ status: 'failed', reason: 'restarts', finishedAt: NOW })
    expect(DIALECT.sqlToQuery(failed.steps.set.restarts).sql).toBe('"pr_reviews"."restarts" + 1')
    expect(boundValues(failed)).toEqual([41, 'running'])
  })
})

describe('findReviewJobIds', () => {
  it('returns the ids that are still stored', async () => {
    queue = [[{ id: 2 }]]

    expect(await db.findReviewJobIds([2, 3])).toEqual(new Set([2]))
    expect(boundValues(callsOf('select')[0])).toEqual([2, 3])
  })
})

describe('finishReviewJob', () => {
  it('deletes the job by id', async () => {
    await db.finishReviewJob(9, null)

    expect(boundValues(callsOf('delete')[0])).toEqual([9])
    expect(callsOf('update')).toHaveLength(0)
  })

  it('fails its review if the run left it running, and only that run', async () => {
    await db.finishReviewJob(9, { id: 40, attempt: 2 })

    const [closed] = callsOf('update', prReviews)

    expect(closed.steps.set).toEqual({ status: 'failed', reason: 'other', finishedAt: NOW, updatedAt: NOW })
    expect(boundValues(closed)).toEqual([40, 'running', 2])
  })
})

describe('dropWaitingReviewJobs', () => {
  it('takes the waiting reviews of a closed PR out of the queue and cancels them', async () => {
    queue = [[{ reviewId: 40 }, { reviewId: 41 }]]

    const dropped = await db.dropWaitingReviewJobs('acme/app#7')

    const [deleted] = callsOf('delete', reviewJobs)
    const [cancelled] = callsOf('update', prReviews)

    expect(dropped).toBe(2)
    expect(callsOf('delete', reviewJobs)).toHaveLength(1)
    expect(callsOf('update', prReviews)).toHaveLength(1)
    expect(lockedKeys()).toEqual([[72_043, 'acme/app#7']])
    expect(boundValues(deleted)).toEqual(['acme/app#7', 'queued'])
    expect(cancelled.steps.set).toEqual({ status: 'cancelled', reason: 'pr_closed', finishedAt: NOW, updatedAt: NOW })
    expect(boundValues(cancelled)).toEqual([40, 41, 'queued'])
  })

  it('cancels nothing when no review of the PR is waiting', async () => {
    queue = [[]]

    expect(await db.dropWaitingReviewJobs('acme/app#7')).toBe(0)
    expect(callsOf('update')).toHaveLength(0)
  })
})
