import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function makeChain(op) {
  const call = { op, steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }
  const chain = {
    from: () => chain,
    where: record('where'),
    set: record('set'),
    values: record('values'),
    for: record('for'),
    orderBy: () => chain,
    limit: () => chain,
    onConflictDoNothing: () => chain,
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
  insert: () => makeChain('insert'),
  update: () => makeChain('update'),
  delete: () => makeChain('delete'),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const db = await import('./review-jobs.js')

const NOW = new Date('2026-12-31T10:00:00Z')
const LATER = new Date('2026-12-31T10:02:00Z')
const DIALECT = new PgDialect()
const PUSH = { kind: 'synchronize', dedupeKey: 'acme/app#7@b2', supersedeKey: 'acme/app#7', delayMs: 120_000 }
const MENTION = { kind: 'mention', dedupeKey: 'acme/app#7@mention-5' }

function callsOf(op) {
  return calls.filter(call => call.op === op)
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
    queue = [[], [{ id: 9 }]]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: true, superseded: false, replacedIds: [] })
    expect(callsOf('delete')).toHaveLength(0)
    expect(callsOf('insert')).toHaveLength(1)
    expect(callsOf('insert')[0].steps.values).toEqual({
      dedupeKey: 'acme/app#7@b2',
      supersedeKey: 'acme/app#7',
      job: PUSH,
      status: 'queued',
      notBefore: LATER,
    })
  })

  it('stores a job without a delay or a supersede key to start right away', async () => {
    queue = [[], [{ id: 9 }]]

    await db.saveReviewJob(MENTION)

    expect(callsOf('select')).toHaveLength(1)
    expect(boundValues(callsOf('select')[0])).toEqual(['acme/app#7@mention-5'])
    expect(callsOf('insert')).toHaveLength(1)
    expect(callsOf('insert')[0].steps.values).toMatchObject({ supersedeKey: null, notBefore: NOW })
  })

  it('locks the PR before reading its jobs, so two pushes at once keep only the newer one', async () => {
    queue = [[], [{ id: 9 }]]

    await db.saveReviewJob(PUSH)

    expect(calls.map(call => call.op)).toEqual(['execute', 'select', 'insert'])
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
    queue = [[{ id: 4, dedupeKey: 'acme/app#7@b2', status, notBefore }]]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: false, reason: 'in-flight' })
    expect(callsOf('insert')).toHaveLength(0)
  })

  it('replaces a twin that is still waiting out its delay', async () => {
    queue = [[{ id: 4, dedupeKey: 'acme/app#7@b2', status: 'queued', notBefore: LATER }], [], [{ id: 9 }]]

    expect(await db.saveReviewJob({ ...PUSH, kind: 'labeled', delayMs: 0 })).toEqual({
      accepted: true,
      superseded: true,
      replacedIds: [4],
    })
  })

  it('deletes every older job of the same PR, the running one included', async () => {
    queue = [
      [
        { id: 2, dedupeKey: 'acme/app#7@a1', status: 'running', notBefore: NOW },
        { id: 3, dedupeKey: 'acme/app#7@a0', status: 'queued', notBefore: LATER },
      ],
      [],
      [{ id: 9 }],
    ]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: true, superseded: true, replacedIds: [2, 3] })
    expect(boundValues(callsOf('select')[0])).toEqual(['acme/app#7@b2', 'acme/app#7'])
    expect(boundValues(callsOf('delete')[0])).toEqual([2, 3])
  })

  it('rejects the job when another delivery stored the same one first', async () => {
    queue = [[], []]

    expect(await db.saveReviewJob(PUSH)).toEqual({ accepted: false, reason: 'in-flight' })
  })
})

describe('claimNextReviewJob', () => {
  it('returns null when no job is due', async () => {
    queue = [[]]

    expect(await db.claimNextReviewJob([])).toBeNull()
    expect(callsOf('update')).toHaveLength(0)
  })

  it('marks the next due job as running and counts the attempt', async () => {
    queue = [[{ id: 9 }], [{ id: 9, job: PUSH }]]

    expect(await db.claimNextReviewJob([])).toEqual({ id: 9, job: PUSH })

    expect(callsOf('select')).toHaveLength(1)
    expect(callsOf('update')).toHaveLength(1)

    const [select] = callsOf('select')
    const [update] = callsOf('update')

    expect(boundValues(select)).toEqual(['queued', NOW.toISOString()])
    expect(select.steps.for).toBe('update')
    expect(update.steps.set).toMatchObject({ status: 'running', startedAt: NOW })
    expect(boundValues(update)).toEqual([9])
  })

  it('skips the PRs that already have a review running', async () => {
    queue = [[]]

    await db.claimNextReviewJob(['acme/app#7', 'acme/app#8'])

    expect(boundValues(callsOf('select')[0])).toEqual(['queued', NOW.toISOString(), 'acme/app#7', 'acme/app#8'])
  })
})

describe('requeueInterruptedReviewJobs', () => {
  it('drops the jobs interrupted too many times and queues the rest again', async () => {
    queue = [[{ job: PUSH }], [{ id: 2 }, { id: 3 }]]

    expect(await db.requeueInterruptedReviewJobs(3)).toEqual({ abandoned: [PUSH], requeued: 2 })

    expect(callsOf('delete')).toHaveLength(1)
    expect(callsOf('update')).toHaveLength(1)

    const [dropped] = callsOf('delete')
    const [requeued] = callsOf('update')

    expect(boundValues(dropped)).toEqual(['running', 3])
    expect(requeued.steps.set).toEqual({ status: 'queued', startedAt: null })
    expect(boundValues(requeued)).toEqual(['running'])
  })
})

describe('findReviewJobIds', () => {
  it('returns the ids that are still stored', async () => {
    queue = [[{ id: 2 }]]

    expect(await db.findReviewJobIds([2, 3])).toEqual(new Set([2]))
    expect(boundValues(callsOf('select')[0])).toEqual([2, 3])
  })
})

describe('deleteReviewJob', () => {
  it('deletes the job by id', async () => {
    await db.deleteReviewJob(9)

    expect(boundValues(callsOf('delete')[0])).toEqual([9])
  })
})
