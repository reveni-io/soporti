import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let calls = []
let respond = () => []

function makeChain(fields) {
  const call = { fields, steps: {} }

  calls.push(call)

  function record(name) {
    return (...values) => {
      call.steps[name] = values.length === 1 ? values[0] : values

      return chain
    }
  }

  const chain = {
    from: record('from'),
    innerJoin: () => chain,
    where: record('where'),
    orderBy: record('orderBy'),
    limit: record('limit'),
    then: (resolve, reject) => Promise.resolve(respond(call)).then(resolve, reject),
  }

  return chain
}

vi.mock('./index.js', () => ({ getDb: () => ({ select: fields => makeChain(fields) }) }))

const { findReviewedPullRequest } = await import('./pr-review-pull-request.js')

const DIALECT = new PgDialect()
const AUTHOR = 'pr-author-login'
const ASKED = new Date('2026-12-30T10:00:00Z')
const STARTED = new Date('2026-12-30T10:03:00Z')
const CHECKED = new Date('2026-12-30T10:05:00Z')
const POSTED = new Date('2026-12-30T10:08:00Z')
const REPLIED = new Date('2026-12-30T11:00:00Z')
const ADDRESS = { repoFullName: 'acme/shop', prNumber: 1284 }

const PULL = {
  id: 5,
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Keep the cart scroll',
  state: 'open',
  branch: 'cart-scroll',
  changedFiles: 14,
  additions: 312,
  deletions: 96,
  openedAt: ASKED,
  mergedAt: null,
  closedAt: null,
  commitsSinceReview: 1,
  hasCommitsSinceReview: true,
}

function review(id, fields = {}) {
  return {
    id,
    status: 'done',
    reason: null,
    kind: 'review_requested',
    requestedBy: 'priya',
    requestedAt: ASKED,
    movedUpBy: null,
    cancelledBy: null,
    startedAt: STARTED,
    finishedAt: POSTED,
    step: 'posting',
    headSha: 'a1b2c3d4e5',
    approved: false,
    reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-1',
    recovered: false,
    textFindings: null,
    summary: null,
    risk: null,
    effort: null,
    ciState: null,
    ...fields,
  }
}

function finding(id, fields = {}) {
  return {
    id,
    reviewId: 40,
    severity: 'minor',
    category: 'bug',
    path: 'src/cart/CartDrawer.jsx',
    startLine: null,
    line: 88,
    title: `Finding ${id}`,
    body: 'The scroll is restored too early.',
    suggestion: null,
    placement: 'thread',
    githubCommentId: String(900 + id),
    fixedCheckedSha: null,
    fixedCheckedAt: null,
    checks: [],
    state: 'unanswered',
    ...fields,
  }
}

function reply(id, fields = {}) {
  return {
    id,
    findingId: 1,
    author: 'marcus-w',
    body: 'Good catch.',
    url: `https://github.com/acme/shop/pull/1284#discussion_r${id}`,
    createdAt: REPLIED,
    decision: null,
    ...fields,
  }
}

function respondWith({ pull = PULL, reviews = [review(40)], findings = [], replies = [] }) {
  respond = call => {
    if ('hasCommitsSinceReview' in call.fields) return pull ? [pull] : []
    if ('ciState' in call.fields) return reviews
    if ('decision' in call.fields) return replies

    return findings
  }
}

function render(fragment) {
  return DIALECT.sqlToQuery(fragment.getSQL ? fragment.getSQL() : fragment)
}

function selectOf(key) {
  return calls.find(call => key in call.fields)
}

function renderedFields(call) {
  return Object.values(call.fields)
    .map(field => render(field).sql)
    .join(' ')
}

beforeEach(() => {
  calls = []
  respond = () => []
})

describe('findReviewedPullRequest', () => {
  it('returns null without reading anything else when Soporti never reviewed that pull request', async () => {
    respondWith({ pull: null })

    const result = await findReviewedPullRequest(ADDRESS)

    expect(result).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('finds the repository whatever the letter case it was written with', async () => {
    respondWith({})

    await findReviewedPullRequest({ repoFullName: 'Acme/Shop', prNumber: 1284 })

    const where = render(calls[0].steps.where)

    expect(where.sql).toContain('lower("reviewed_pull_requests"."repo_full_name") = lower($1)')
    expect(where.params).toEqual(['Acme/Shop', 1284])
    expect(calls[0].steps.limit).toBe(1)
  })

  it('reads the published findings, their replies that were not deleted and the reviews of that pull request only', async () => {
    respondWith({})

    await findReviewedPullRequest(ADDRESS)

    const findings = render(selectOf('placement').steps.where)
    const replies = render(selectOf('decision').steps.where)
    const reviews = selectOf('ciState')

    expect(findings.params).toEqual([5, 'thread', 'outside_diff', 'nitpick', 'inline_in_body'])
    expect(replies.sql).toContain('"pr_review_finding_replies"."deleted_at" is null')
    expect(replies.params).toEqual([5, 'thread'])
    expect(render(reviews.steps.where).params).toEqual([5])
    expect(reviews.steps.orderBy.map(part => render(part).sql)).toEqual([
      '"pr_reviews"."requested_at" desc',
      '"pr_reviews"."id" desc',
    ])
  })

  it('gives each finding with a thread its answer, its checks and its conversation, the most severe first', async () => {
    const checks = [
      { focus: 'call-path', verdict: 'confirmed', severity: 'major', checked: true, evidence: 'Only caller.' },
    ]

    respondWith({
      findings: [
        finding(1, { state: 'fixed', fixedCheckedSha: 'c0ffee1', fixedCheckedAt: CHECKED }),
        finding(2, { severity: 'major', checks, suggestion: 'flushSync(() => setItems(next))' }),
      ],
      replies: [reply(71, { decision: 'fixed' }), reply(72, { findingId: 2, body: 'Looking at it.' })],
    })

    const { findings } = await findReviewedPullRequest(ADDRESS)

    expect(findings.map(entry => entry.id)).toEqual([2, 1])
    expect(findings[0]).toEqual({
      id: 2,
      severity: 'major',
      category: 'bug',
      path: 'src/cart/CartDrawer.jsx',
      startLine: null,
      line: 88,
      title: 'Finding 2',
      body: 'The scroll is restored too early.',
      suggestion: 'flushSync(() => setItems(next))',
      placement: 'thread',
      postedAt: POSTED,
      checks: [{ focus: 'call-path', verdict: 'confirmed', checked: true, evidence: 'Only caller.' }],
      state: 'unanswered',
      githubCommentId: '902',
      fixedCheckedSha: null,
      fixedCheckedAt: null,
      replies: [
        {
          id: 72,
          author: 'marcus-w',
          body: 'Looking at it.',
          url: 'https://github.com/acme/shop/pull/1284#discussion_r72',
          createdAt: REPLIED,
          decision: null,
        },
      ],
    })
    expect(findings[1]).toMatchObject({ state: 'fixed', fixedCheckedSha: 'c0ffee1', fixedCheckedAt: CHECKED })
    expect(findings[1].replies.map(entry => entry.id)).toEqual([71])
  })

  it('lists the findings that are only in the review text apart, with no answer to give', async () => {
    respondWith({
      findings: [
        finding(1),
        finding(2, { placement: 'nitpick', severity: 'nit', githubCommentId: null }),
        finding(3, { placement: 'outside_diff', githubCommentId: null }),
      ],
    })

    const { findings, textOnlyFindings } = await findReviewedPullRequest(ADDRESS)

    expect(findings.map(entry => entry.id)).toEqual([1])
    expect(textOnlyFindings.map(entry => [entry.id, entry.placement])).toEqual([
      [3, 'outside_diff'],
      [2, 'nitpick'],
    ])
    expect(textOnlyFindings[0]).not.toHaveProperty('state')
    expect(textOnlyFindings[0]).not.toHaveProperty('replies')
  })

  it('never returns the author of the pull request, not even inside what the checks or the finding rows carry', async () => {
    const checks = [{ focus: 'refutation', verdict: 'confirmed', checked: false, evidence: 'None.', author: AUTHOR }]

    respondWith({
      reviews: [review(41, { kind: 'synchronize', requestedBy: AUTHOR }), review(40)],
      findings: [finding(1, { checks, threadResolvedBy: AUTHOR })],
    })

    const result = await findReviewedPullRequest(ADDRESS)

    expect(result.reviews.map(entry => entry.requestedBy)).toEqual([null, 'priya'])
    expect(renderedFields(selectOf('placement'))).not.toContain('thread_resolved_by')
    expect(JSON.stringify(result)).not.toContain(AUTHOR)
  })

  it('takes what the pull request changes, its risk, effort and checks from the newest finished review that has each', async () => {
    respondWith({
      reviews: [
        review(43, { status: 'running', finishedAt: null, summary: 'Half written' }),
        review(42, { risk: 'low', ciState: 'completed' }),
        review(41, { status: 'failed', effort: 5 }),
        review(40, { summary: 'Keeps the scroll.', risk: 'high', effort: 2, ciState: 'failed' }),
      ],
    })

    const { pullRequest } = await findReviewedPullRequest(ADDRESS)

    expect(pullRequest).toEqual({
      ...PULL,
      summary: 'Keeps the scroll.',
      risk: 'low',
      effort: 2,
      ciState: 'completed',
    })
  })

  it('leaves each of those facts empty when no finished review has it', async () => {
    respondWith({ reviews: [review(40, { status: 'failed', summary: 'Never posted' })] })

    const { pullRequest } = await findReviewedPullRequest(ADDRESS)

    expect(pullRequest).toMatchObject({ summary: null, risk: null, effort: null, ciState: null })
  })

  it('tells of each review who asked, on which commit, what it posted and which fixes it checked', async () => {
    const recoveredAt = new Date('2026-12-12T09:00:00Z')

    respondWith({
      reviews: [
        review(41, { kind: 'mention_command', requestedBy: 'jun', headSha: 'c0ffee1' }),
        review(40, {
          recovered: true,
          kind: null,
          requestedBy: null,
          requestedAt: recoveredAt,
          startedAt: null,
          finishedAt: recoveredAt,
          textFindings: 3,
        }),
      ],
      findings: [
        finding(1, { reviewId: 40, state: 'fixed', fixedCheckedSha: 'c0ffee1', fixedCheckedAt: CHECKED }),
        finding(2, { reviewId: 41 }),
        finding(3, { reviewId: 41, placement: 'nitpick', githubCommentId: null }),
      ],
    })

    const { reviews, findings } = await findReviewedPullRequest(ADDRESS)

    expect(reviews[0]).toEqual({
      id: 41,
      status: 'done',
      reason: null,
      kind: 'mention_command',
      requestedBy: 'jun',
      requestedAt: ASKED,
      movedUpBy: null,
      cancelledBy: null,
      startedAt: STARTED,
      finishedAt: POSTED,
      step: 'posting',
      commit: 'c0ffee1',
      approved: false,
      reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-1',
      recovered: false,
      textFindings: null,
      found: 2,
      checkedFixes: 1,
    })
    expect(reviews[1]).toMatchObject({ recovered: true, requestedBy: null, found: 4, checkedFixes: 0, textFindings: 3 })
    expect(findings.find(entry => entry.id === 1).postedAt).toEqual(recoveredAt)
  })

  it('tells who moved a review up and who cancelled it', async () => {
    respondWith({
      reviews: [
        review(42, { status: 'cancelled', reason: 'by_admin', movedUpBy: 'Lee Chen', cancelledBy: 'Ada Lovelace' }),
      ],
    })

    const { reviews } = await findReviewedPullRequest(ADDRESS)

    expect(reviews[0]).toMatchObject({ reason: 'by_admin', movedUpBy: 'Lee Chen', cancelledBy: 'Ada Lovelace' })
  })
})
