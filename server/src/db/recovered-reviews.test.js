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
    orderBy: record('orderBy'),
    set: record('set'),
    values: record('values'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
  transaction: work => work(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { saveRecoveredPullRequest } = await import('./recovered-reviews.js')
const { prReviewFindings, prReviews, reviewedPullRequests } = await import('./schema.js')

const PUBLISHED_AT = new Date('2026-12-10T09:30:00Z')
const PULL_REQUEST = { repoFullName: 'acme/shop', prNumber: 7, title: 'Fix the checkout total' }
const REVIEW_URL = 'https://github.com/acme/shop/pull/7#pullrequestreview-301'

function finding(overrides = {}) {
  return {
    severity: 'major',
    category: 'bug',
    path: 'src/checkout.js',
    startLine: null,
    line: 11,
    title: 'The total goes negative on refunds.',
    body: 'sumItems subtracts refunds.',
    evidence: null,
    suggestion: null,
    fixPrompt: 'Clamp the total to zero.',
    githubCommentId: '9001',
    ...overrides,
  }
}

function recoveredReview(overrides = {}) {
  return {
    githubReviewId: '301',
    reviewUrl: REVIEW_URL,
    publishedAt: PUBLISHED_AT,
    headSha: 'deadbeef',
    approved: false,
    kind: 'labeled',
    textFindings: 2,
    summary: null,
    risk: null,
    effort: null,
    findings: [finding()],
    skippedFindings: 0,
    ...overrides,
  }
}

function callsOf(op, table) {
  return calls.filter(call => call.op === op && call.table === table)
}

beforeEach(() => {
  calls = []
  results = []
})

describe('saveRecoveredPullRequest', () => {
  it('saves a new review as done and recovered, at the time github published it, with its findings in threads', async () => {
    results = [[{ id: 5 }], [], [{ id: 50 }]]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview({ summary: 'Sums the items.' })])

    expect(saved).toEqual({ pullRequestId: 5, deferred: false, reviews: 1, completed: 0, findings: 1 })
    expect(callsOf('insert', reviewedPullRequests)[0].steps.values).toMatchObject({
      repoFullName: 'acme/shop',
      prNumber: 7,
    })
    expect(callsOf('insert', prReviews)[0].steps.values).toEqual({
      pullRequestId: 5,
      status: 'done',
      kind: 'labeled',
      requestedAt: PUBLISHED_AT,
      finishedAt: PUBLISHED_AT,
      headSha: 'deadbeef',
      approved: false,
      reviewUrl: REVIEW_URL,
      recovered: true,
      textFindings: 2,
      summary: 'Sums the items.',
      risk: null,
      effort: null,
    })
    expect(callsOf('insert', prReviewFindings)[0].steps.values).toEqual([
      {
        reviewId: 50,
        finalSeverity: 'major',
        category: 'bug',
        path: 'src/checkout.js',
        startLine: null,
        line: 11,
        title: 'The total goes negative on refunds.',
        body: 'sumItems subtracts refunds.',
        suggestion: null,
        fixPrompt: 'Clamp the total to zero.',
        evidence: null,
        placement: 'thread',
        githubCommentId: '9001',
      },
    ])
  })

  it('saves a review without findings in threads without inserting findings', async () => {
    results = [[{ id: 5 }], [], [{ id: 50 }]]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview({ findings: [], approved: true })])

    expect(saved).toMatchObject({ reviews: 1, findings: 0 })
    expect(callsOf('insert', prReviewFindings)).toHaveLength(0)
  })

  it('saves nothing while a review of the pull request is unfinished, so it can come back to it', async () => {
    results = [[{ id: 5 }], [{ id: 60, status: 'running', reviewUrl: null }]]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview()])

    expect(saved).toEqual({ pullRequestId: 5, deferred: true })
    expect(callsOf('insert', prReviews)).toHaveLength(0)
    expect(callsOf('insert', prReviewFindings)).toHaveLength(0)
  })

  it('does not save again a review it already has and fills in its findings and text count when it has none', async () => {
    results = [[{ id: 5 }], [{ id: 60, status: 'done', reviewUrl: REVIEW_URL }], []]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview()])

    expect(saved).toEqual({ pullRequestId: 5, deferred: false, reviews: 0, completed: 1, findings: 1 })
    expect(callsOf('insert', prReviews)).toHaveLength(0)
    expect(callsOf('insert', prReviewFindings)[0].steps.values).toEqual([
      expect.objectContaining({ reviewId: 60, githubCommentId: '9001' }),
    ])
    expect(callsOf('update', prReviews)[0].steps.set).toMatchObject({ textFindings: 2 })
  })

  it('does not count as completed a stored review without findings when github has none either', async () => {
    results = [[{ id: 5 }], [{ id: 60, status: 'done', reviewUrl: REVIEW_URL }], []]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview({ findings: [] })])

    expect(saved).toMatchObject({ reviews: 0, completed: 0, findings: 0 })
    expect(callsOf('insert', prReviewFindings)).toHaveLength(0)
  })

  it('links the findings it saved without their comment, by file and title, and adds none', async () => {
    const stored = [
      { id: 70, placement: 'nitpick', path: 'src/checkout.js', title: 'The total goes negative on refunds.' },
      { id: 71, placement: 'thread', path: 'src/checkout.js', title: 'The total goes\nnegative on refunds.' },
      { id: 72, placement: 'thread', path: 'src/cart.js', title: 'Other.', githubCommentId: null },
    ]
    results = [[{ id: 5 }], [{ id: 60, status: 'done', reviewUrl: REVIEW_URL }], stored]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [
      recoveredReview({ findings: [finding(), finding({ githubCommentId: '9002', title: 'Not stored.' })] }),
    ])

    expect(saved).toMatchObject({ reviews: 0, completed: 1, findings: 1 })
    expect(callsOf('insert', prReviewFindings)).toHaveLength(0)
    expect(callsOf('update', prReviewFindings)).toHaveLength(1)
    expect(callsOf('update', prReviewFindings)[0].steps.set).toEqual({ githubCommentId: '9001' })
    expect(callsOf('update', prReviews)).toHaveLength(0)
  })

  it('links findings that share a file and a title by their line first', async () => {
    const title = 'The total goes negative on refunds.'
    const stored = [
      { id: 71, placement: 'thread', path: 'src/checkout.js', line: 11, title },
      { id: 72, placement: 'thread', path: 'src/checkout.js', line: 40, title },
    ]
    results = [[{ id: 5 }], [{ id: 60, status: 'done', reviewUrl: REVIEW_URL }], stored]

    await saveRecoveredPullRequest(PULL_REQUEST, [
      recoveredReview({ findings: [finding({ githubCommentId: '9002', line: 40 }), finding({ line: 12 })] }),
    ])

    expect(callsOf('update', prReviewFindings).map(call => call.steps.set)).toEqual([
      { githubCommentId: '9002' },
      { githubCommentId: '9001' },
    ])
    expect(
      callsOf('update', prReviewFindings).map(call => new PgDialect().sqlToQuery(call.steps.where).params)
    ).toEqual([[72], [71]])
  })

  it('leaves a stored review whose findings are already linked as it is', async () => {
    const stored = [{ id: 71, placement: 'thread', path: 'src/checkout.js', title: 'T.', githubCommentId: '9001' }]
    results = [[{ id: 5 }], [{ id: 60, status: 'done', reviewUrl: REVIEW_URL }], stored]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview()])

    expect(saved).toMatchObject({ reviews: 0, completed: 0, findings: 0 })
    expect(calls.filter(call => call.op !== 'select' && call.table !== reviewedPullRequests)).toHaveLength(0)
  })

  it('tells a stored review of another github review apart and saves the recovered one next to it', async () => {
    const other = 'https://github.com/acme/shop/pull/7#pullrequestreview-300'
    const stored = [
      { id: 60, status: 'done', reviewUrl: other },
      { id: 61, status: 'failed', reviewUrl: null },
    ]
    results = [[{ id: 5 }], stored, [{ id: 62 }]]

    const saved = await saveRecoveredPullRequest(PULL_REQUEST, [recoveredReview()])

    expect(saved).toMatchObject({ reviews: 1, completed: 0 })
    expect(callsOf('insert', prReviews)).toHaveLength(1)
    expect(callsOf('insert', prReviews)[0].steps.values).toMatchObject({
      pullRequestId: 5,
      status: 'done',
      reviewUrl: REVIEW_URL,
      requestedAt: PUBLISHED_AT,
      recovered: true,
    })
  })
})
