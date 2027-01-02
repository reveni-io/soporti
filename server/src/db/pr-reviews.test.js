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
    from: record('from'),
    orderBy: record('orderBy'),
    for: record('for'),
    limit: record('limit'),
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
  select: () => makeChain('select', null),
  transaction: work => work(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const {
  cancelClosedPullRequestReviews,
  completeRunningReview,
  findLastReviewedSha,
  recordReviewRequest,
  saveCommitsSinceReview,
  updateRunningReview,
  updateStoredPullRequest,
} = await import('./pr-reviews.js')
const { prReviews, reviewedPullRequests } = await import('./schema.js')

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
  it('reuses one waiting review, no longer moved up, and cancels any other left behind, so none stays queued without a job', async () => {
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
      movedUpBy: null,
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
  })

  it('tells whether the review was still running on that attempt, so posting can stop when it was cancelled', async () => {
    results = [[{ id: 40 }], []]

    const running = await updateRunningReview({ id: 40, attempt: 2 }, { step: 'posting' })
    const cancelled = await updateRunningReview({ id: 40, attempt: 2 }, { step: 'posting' })

    expect(running).toBe(true)
    expect(cancelled).toBe(false)
  })
})

describe('updateStoredPullRequest', () => {
  const MERGED = {
    number: 12,
    title: 'Keep the cart scroll',
    state: 'closed',
    head: { ref: 'fix/cart-scroll', sha: 'b71e04d' },
    changed_files: 3,
    additions: 40,
    deletions: 12,
    created_at: '2026-12-30T09:00:00Z',
    merged_at: '2026-12-31T09:30:00Z',
    closed_at: '2026-12-31T09:30:00Z',
    user: { login: 'dana' },
  }

  it('updates a stored PR with what GitHub says about it, without its author, and returns its id and state', async () => {
    results = [[{ id: 5, state: 'merged' }]]

    const stored = await updateStoredPullRequest('acme/shop', MERGED)

    const [update] = updatesOf(reviewedPullRequests)

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(calls.filter(call => call.op === 'select')).toHaveLength(0)
    expect(stored).toEqual({ id: 5, state: 'merged' })
    expect(update.steps.set).toEqual({
      title: 'Keep the cart scroll',
      branch: 'fix/cart-scroll',
      changedFiles: 3,
      additions: 40,
      deletions: 12,
      headSha: 'b71e04d',
      state: 'merged',
      openedAt: new Date('2026-12-30T09:00:00Z'),
      mergedAt: new Date('2026-12-31T09:30:00Z'),
      closedAt: new Date('2026-12-31T09:30:00Z'),
      updatedAt: NOW,
    })
    expect(boundValues(update)).toEqual(['acme/shop', 12])
  })

  it('stores a PR closed without merging as closed, and a reopened one as open with no close date', async () => {
    results = [[{ id: 5 }], [{ id: 5 }]]

    await updateStoredPullRequest('acme/shop', { ...MERGED, merged_at: null })
    await updateStoredPullRequest('acme/shop', { ...MERGED, state: 'open', merged_at: null, closed_at: null })

    const [closed, reopened] = updatesOf(reviewedPullRequests)

    expect(updatesOf(reviewedPullRequests)).toHaveLength(2)
    expect(closed.steps.set).toMatchObject({ state: 'closed', mergedAt: null })
    expect(reopened.steps.set).toMatchObject({ state: 'open', mergedAt: null, closedAt: null })
  })

  it('keeps the stored values GitHub did not send and redacts secrets from the title and the branch', async () => {
    results = [[{ id: 5 }]]

    await updateStoredPullRequest('acme/shop', {
      number: 12,
      state: 'open',
      title: 'Rotate ghp_abcdefghijklmnopqrstuvwxyz0123',
      head: { ref: 'fix/ghp_abcdefghijklmnopqrstuvwxyz0123', sha: 'b71e04d' },
    })

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(updatesOf(reviewedPullRequests)[0].steps.set).toEqual({
      title: 'Rotate [redacted]',
      branch: 'fix/[redacted]',
      headSha: 'b71e04d',
      state: 'open',
      updatedAt: NOW,
    })
  })

  it('clears a merge date GitHub sends as null', async () => {
    results = [[{ id: 5 }]]

    await updateStoredPullRequest('acme/shop', { number: 12, state: 'open', merged_at: null })

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(updatesOf(reviewedPullRequests)[0].steps.set).toEqual({ state: 'open', mergedAt: null, updatedAt: NOW })
  })

  it('only writes a payload that is not older than the one stored, and returns the newer stored state', async () => {
    results = [[], [{ id: 5, state: 'merged' }]]

    const stored = await updateStoredPullRequest('acme/shop', {
      ...MERGED,
      state: 'open',
      merged_at: null,
      updated_at: '2026-12-31T09:00:00Z',
    })

    const [update] = updatesOf(reviewedPullRequests)
    const lookups = calls.filter(call => call.op === 'select')

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(update.steps.set.githubUpdatedAt).toEqual(new Date('2026-12-31T09:00:00Z'))
    expect(boundValues(update)).toEqual(['acme/shop', 12, '2026-12-31T09:00:00.000Z'])
    expect(lookups).toHaveLength(1)
    expect(boundValues(lookups[0])).toEqual(['acme/shop', 12])
    expect(stored).toEqual({ id: 5, state: 'merged' })
  })

  it('creates nothing and returns null for a PR Soporti never reviewed', async () => {
    results = [[], []]

    expect(await updateStoredPullRequest('acme/shop', MERGED)).toBeNull()
    expect(calls.filter(call => call.op === 'insert')).toHaveLength(0)
  })
})

describe('findLastReviewedSha', () => {
  it('returns the commit of the latest done review of the PR', async () => {
    results = [[{ headSha: 'b71e04d' }]]

    const sha = await findLastReviewedSha(5)

    const [select] = calls

    expect(calls).toHaveLength(1)
    expect(sha).toBe('b71e04d')
    expect(boundValues(select)).toEqual([5, 'done'])
    expect(select.steps.limit).toBe(1)
  })

  it('returns null when the PR has no done review', async () => {
    results = [[]]

    expect(await findLastReviewedSha(5)).toBeNull()
  })
})

describe('saveCommitsSinceReview', () => {
  it.each([
    ['counts the commits pushed on top of the reviewed one', { status: 'ahead', aheadBy: 3 }, 3, true],
    ['counts none when the head is the reviewed commit', { status: 'identical', aheadBy: 0 }, 0, false],
    ['records that there are some after a rebase, without a count', { status: 'diverged', aheadBy: 2 }, null, true],
    ['counts none after a force-push back to an older commit', { status: 'behind', aheadBy: 0 }, 0, false],
  ])('%s', async (_label, comparison, commitsSinceReview, hasCommitsSinceReview) => {
    await saveCommitsSinceReview({ pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' }, comparison)

    const [update] = updatesOf(reviewedPullRequests)

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(update.steps.set).toEqual({ commitsSinceReview, hasCommitsSinceReview, updatedAt: NOW })
  })

  it('writes the count only while the PR is still on the head it was measured to and its last done review is the base', async () => {
    const counted = { pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' }

    await saveCommitsSinceReview(counted, { status: 'ahead', aheadBy: 1 })

    const [update] = updatesOf(reviewedPullRequests)

    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(boundValues(update)).toEqual([5, 'c0ffee1', 5, 'done', 'b71e04d'])
  })
})

describe('cancelClosedPullRequestReviews', () => {
  it('cancels the given reviews that are still waiting because their PR closed', async () => {
    await cancelClosedPullRequestReviews(handle, [40, 41])

    const [update] = updatesOf(prReviews)

    expect(updatesOf(prReviews)).toHaveLength(1)
    expect(update.steps.set).toEqual({ status: 'cancelled', reason: 'pr_closed', finishedAt: NOW, updatedAt: NOW })
    expect(boundValues(update)).toEqual([40, 41, 'queued'])
  })

  it('writes nothing without reviews', async () => {
    await cancelClosedPullRequestReviews(handle, [])

    expect(calls).toHaveLength(0)
  })
})

describe('completeRunningReview', () => {
  it('marks the current run done and clears the commits since the review when the PR is still on that commit', async () => {
    results = [[{ pullRequestId: 5, headSha: 'b71e04d' }], [{ headSha: 'b71e04d' }]]

    const moved = await completeRunningReview({ id: 40, attempt: 2 }, { headSha: 'b71e04d', finishedAt: NOW })

    const [review] = updatesOf(prReviews)
    const [pr] = updatesOf(reviewedPullRequests)
    const selects = calls.filter(call => call.op === 'select')
    const [locked] = selects

    expect(selects).toHaveLength(1)
    expect(updatesOf(prReviews)).toHaveLength(1)
    expect(updatesOf(reviewedPullRequests)).toHaveLength(1)
    expect(moved).toBeNull()
    expect(review.steps.set).toEqual({ headSha: 'b71e04d', finishedAt: NOW, status: 'done', updatedAt: NOW })
    expect(boundValues(review)).toEqual([40, 'running', 2])
    expect(boundValues(locked)).toEqual([5])
    expect(locked.steps.for).toBe('update')
    expect(pr.steps.set).toEqual({ commitsSinceReview: 0, hasCommitsSinceReview: false, updatedAt: NOW })
    expect(boundValues(pr)).toEqual([5])
  })

  it('returns the reviewed and the current commit when a push landed while the review ran', async () => {
    results = [[{ pullRequestId: 5, headSha: 'b71e04d' }], [{ headSha: 'c0ffee1' }]]

    const moved = await completeRunningReview({ id: 40, attempt: 2 }, { headSha: 'b71e04d' })

    expect(moved).toEqual({ pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' })
    expect(updatesOf(reviewedPullRequests)).toHaveLength(0)
  })

  it('leaves the PR alone when the run was no longer current', async () => {
    results = [[]]

    expect(await completeRunningReview({ id: 40, attempt: 2 }, { headSha: 'b71e04d' })).toBeNull()
    expect(updatesOf(prReviews)).toHaveLength(1)
    expect(calls.filter(call => call.op === 'select')).toHaveLength(0)
    expect(updatesOf(reviewedPullRequests)).toHaveLength(0)
  })
})
