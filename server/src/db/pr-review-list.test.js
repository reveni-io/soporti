import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let calls = []
let respond = () => []

function makeChain(op, fields) {
  const call = { op, fields, steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }

  const chain = {
    from: record('from'),
    leftJoin: () => chain,
    innerJoin: () => chain,
    where: record('where'),
    orderBy: (...order) => {
      call.steps.orderBy = order

      return chain
    },
    limit: record('limit'),
    offset: record('offset'),
    groupBy: (...groups) => {
      call.steps.groupBy = groups

      return chain
    },
    then: (resolve, reject) => Promise.resolve(respond(call)).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: fields => makeChain('select', fields),
  selectDistinct: fields => makeChain('selectDistinct', fields),
}

const findNeedsAttention = vi.fn()

vi.mock('./index.js', () => ({ getDb: () => handle }))
vi.mock('./pr-review-attention.js', () => ({ findNeedsAttention }))

const { findReview, listReviewActivity, listReviewedPullRequests } = await import('./pr-review-list.js')

const DIALECT = new PgDialect()
const AUTHOR = 'pr-author-login'
const OPENED = new Date('2026-12-30T09:00:00Z')
const ASKED = new Date('2026-12-31T10:00:00Z')
const STARTED = new Date('2026-12-31T10:03:00Z')

function render(fragment) {
  return DIALECT.sqlToQuery(fragment)
}

function selectsOf(key) {
  return calls.filter(call => call.fields && key in call.fields)
}

function renderedFields(call) {
  return Object.values(call.fields)
    .map(field => render(field.getSQL ? field.getSQL() : field).sql)
    .join(' ')
}

beforeEach(() => {
  calls = []
  respond = () => []
  findNeedsAttention.mockReset()
  findNeedsAttention.mockResolvedValue(new Map())
})

describe('listReviewActivity', () => {
  const RUNNING_REVIEW = {
    jobId: 7,
    jobStatus: 'running',
    requestedAt: ASKED,
    startsAt: ASKED,
    startedAt: STARTED,
    kind: 'review_requested',
    repoFullName: 'acme/shop',
    prNumber: 12,
    jobTitle: 'Raw title from the webhook',
    mentionRequestedBy: null,
    reviewId: 40,
    requestedBy: 'priya',
    restarts: 1,
    step: 'finding',
    passes: [{ status: 'completed' }, { status: 'failed' }, { status: 'running' }, { status: 'waiting' }],
    checksDone: 0,
    checksTotal: 0,
    title: 'Keep the cart scroll',
    changedFiles: 9,
    authorLogin: AUTHOR,
  }
  const MENTION = {
    jobId: 8,
    jobStatus: 'queued',
    requestedAt: ASKED,
    startsAt: ASKED,
    startedAt: null,
    kind: 'mention',
    repoFullName: 'acme/shop',
    prNumber: 15,
    jobTitle: 'Retry webhooks with backoff',
    mentionRequestedBy: 'jun',
    reviewId: null,
    requestedBy: null,
    restarts: null,
    step: null,
    passes: null,
    checksDone: null,
    checksTotal: null,
    title: null,
    changedFiles: null,
  }
  const PUSH = {
    ...MENTION,
    jobId: 9,
    kind: 'synchronize',
    prNumber: 16,
    jobTitle: 'Rotate ghp_abcdefghijklmnopqrstuvwxyz0123',
    mentionRequestedBy: null,
    startsAt: new Date('2026-12-31T10:05:00Z'),
  }

  function respondWith(jobs, lastFinishedAt = null) {
    respond = call => (call.fields.lastFinishedAt ? [{ lastFinishedAt }] : jobs)
  }

  it('splits the running jobs from the waiting ones, numbering the waiting ones in the order the queue claims them', async () => {
    respondWith([RUNNING_REVIEW, MENTION, PUSH])

    const activity = await listReviewActivity()

    const [jobs] = selectsOf('jobId')
    const order = jobs.steps.orderBy.map(part => render(part).sql)

    expect(order).toEqual(['"review_jobs"."not_before" asc', '"review_jobs"."id" asc'])
    expect(activity.running.map(job => job.jobId)).toEqual([7])
    expect(activity.waiting.map(job => [job.jobId, job.position])).toEqual([
      [8, 1],
      [9, 2],
    ])
    expect(activity.waiting[1].startsAt).toEqual(new Date('2026-12-31T10:05:00Z'))
  })

  it('says who moved a waiting review up, and nobody for a job that was not moved', async () => {
    const movedUp = { ...RUNNING_REVIEW, jobId: 10, jobStatus: 'queued', startedAt: null, movedUpBy: 'Ada Lovelace' }
    respondWith([movedUp, MENTION])

    const { waiting } = await listReviewActivity()

    expect(waiting.map(job => [job.jobId, job.movedUpBy])).toEqual([
      [10, 'Ada Lovelace'],
      [8, null],
    ])
  })

  it('describes a running review with its step, its passes done and who asked for it', async () => {
    respondWith([RUNNING_REVIEW])

    const { running } = await listReviewActivity()

    expect(running).toEqual([
      {
        jobId: 7,
        kind: 'review_requested',
        reviewId: 40,
        repoFullName: 'acme/shop',
        prNumber: 12,
        title: 'Keep the cart scroll',
        requestedBy: 'priya',
        requestedAt: ASKED,
        restarts: 1,
        startedAt: STARTED,
        step: 'finding',
        passesDone: 2,
        passesTotal: 4,
        checksDone: 0,
        checksTotal: 0,
        changedFiles: 9,
      },
    ])
  })

  it('names who asked a question in a comment, and redacts a title that only the job carries', async () => {
    respondWith([MENTION, PUSH])

    const { waiting } = await listReviewActivity()

    expect(waiting[0]).toMatchObject({ kind: 'mention', title: 'Retry webhooks with backoff', requestedBy: 'jun' })
    expect(waiting[1]).toMatchObject({ title: 'Rotate [redacted]', requestedBy: null, restarts: 0 })
  })

  it('names nobody as who asked for a review that a push started, since whoever pushed is usually the author', async () => {
    const pushedByAuthor = { ...RUNNING_REVIEW, kind: 'synchronize', requestedBy: AUTHOR }
    respondWith([pushedByAuthor, { ...PUSH, reviewId: 41, requestedBy: AUTHOR }])

    const { running, waiting } = await listReviewActivity()

    expect(running[0].requestedBy).toBeNull()
    expect(waiting[0].requestedBy).toBeNull()
    expect(JSON.stringify({ running, waiting })).not.toContain(AUTHOR)
  })

  it('never selects nor returns the author of the pull request', async () => {
    respondWith([RUNNING_REVIEW, MENTION])

    const activity = await listReviewActivity()

    const [jobs] = selectsOf('jobId')

    expect(renderedFields(jobs)).not.toContain('authorLogin')
    expect(JSON.stringify(activity)).not.toContain(AUTHOR)
  })

  it('brings the passes only of the running jobs and tells when the last review finished', async () => {
    const finishedAt = new Date('2026-12-31T09:48:00Z')
    respondWith([], finishedAt)

    const activity = await listReviewActivity()

    const [jobs] = selectsOf('jobId')
    const [finished] = selectsOf('lastFinishedAt')

    expect(render(jobs.fields.passes).sql).toBe('case when "review_jobs"."status" = $1 then "pr_reviews"."passes" end')
    expect(render(finished.steps.where).params).toEqual(['done', 'failed'])
    expect(activity).toEqual({ running: [], waiting: [], lastFinishedAt: finishedAt })
  })
})

describe('listReviewedPullRequests', () => {
  const PULL_REQUEST = {
    id: 5,
    repoFullName: 'acme/shop',
    prNumber: 1284,
    title: 'Cart drawer: keep the scroll',
    state: 'open',
    openedAt: OPENED,
    mergedAt: null,
    closedAt: null,
    commitsSinceReview: null,
    hasCommitsSinceReview: true,
  }
  const COUNTS = { open: 12, closed: 214, all: 226 }

  function review(id, status, fields = {}) {
    return {
      id,
      pullRequestId: 5,
      status,
      reason: null,
      approved: null,
      requestedAt: ASKED,
      finishedAt: null,
      textFindings: null,
      ...fields,
    }
  }

  function findingCount(fields) {
    return { pullRequestId: 5, inText: 0, fixed: 0, declined: 0, closed_unanswered: 0, unanswered: 0, ...fields }
  }

  function respondWith({
    pullRequests = [PULL_REQUEST],
    reviews = [],
    counts = COUNTS,
    repos = ['acme/shop'],
    findingCounts = [],
  }) {
    respond = call => {
      if (call.op === 'selectDistinct') return repos.map(repoFullName => ({ repoFullName }))
      if ('open' in call.fields) return [counts]
      if ('inText' in call.fields) return findingCounts
      if ('pullRequestId' in call.fields) return reviews

      return pullRequests
    }
  }

  async function shownReview(reviews) {
    respondWith({ reviews })

    const { pullRequests } = await listReviewedPullRequests({ tab: 'open', query: '', repo: '', page: 1, pageSize: 20 })

    return pullRequests[0].review
  }

  it('shows the review in progress before any earlier result', async () => {
    const shown = await shownReview([review(1, 'done', { approved: true }), review(2, 'queued')])

    expect(shown).toMatchObject({ id: 2, status: 'queued' })
  })

  it('keeps showing an approval when a later review was cancelled because the pull request was merged', async () => {
    const finishedAt = new Date('2026-12-31T11:00:00Z')
    const shown = await shownReview([
      review(1, 'done', { approved: true, finishedAt }),
      review(2, 'cancelled', { reason: 'pr_closed' }),
    ])

    expect(shown).toEqual({
      id: 1,
      status: 'done',
      reason: null,
      approved: true,
      requestedAt: ASKED,
      finishedAt,
    })
  })

  it('shows a failure that came after the last finished review', async () => {
    const shown = await shownReview([review(1, 'done'), review(3, 'failed', { reason: 'model_unavailable' })])

    expect(shown).toMatchObject({ id: 3, status: 'failed', reason: 'model_unavailable' })
  })

  it('shows the latest review by date, not the one saved last, as a review recovered from github is', async () => {
    const recoveredAt = new Date('2026-12-15T10:00:00Z')
    const shown = await shownReview([
      review(1, 'done', { approved: true }),
      review(9, 'done', { approved: false, requestedAt: recoveredAt, finishedAt: recoveredAt }),
    ])

    expect(shown).toMatchObject({ id: 1, approved: true })
  })

  it('says who cancelled the review it shows', async () => {
    const shown = await shownReview([review(1, 'cancelled', { reason: 'by_admin', cancelledBy: 'Ada Lovelace' })])

    expect(shown).toMatchObject({ status: 'cancelled', reason: 'by_admin', cancelledBy: 'Ada Lovelace' })
  })

  it('shows the latest cancelled review only when no review ever finished', async () => {
    const shown = await shownReview([review(1, 'cancelled'), review(4, 'cancelled', { reason: 'pr_closed' })])

    expect(shown).toMatchObject({ id: 4, status: 'cancelled', reason: 'pr_closed' })
  })

  it('counts the finished reviews of each pull request and keeps what changed since the last one', async () => {
    respondWith({ reviews: [review(1, 'done'), review(2, 'failed'), review(3, 'done')] })

    const { pullRequests } = await listReviewedPullRequests({ tab: 'open', query: '', repo: '', page: 1, pageSize: 20 })

    expect(pullRequests[0]).toMatchObject({
      repoFullName: 'acme/shop',
      prNumber: 1284,
      reviewsDone: 2,
      commitsSinceReview: null,
      hasCommitsSinceReview: true,
    })
  })

  it('offers every repository once, in alphabetical order, whatever the filters', async () => {
    respondWith({ repos: ['acme/api', 'acme/shop'] })

    const result = await listReviewedPullRequests({
      tab: 'open',
      query: 'cart',
      repo: 'acme/shop',
      page: 1,
      pageSize: 20,
    })

    const repos = calls.find(call => call.op === 'selectDistinct')

    expect(result.repos).toEqual(['acme/api', 'acme/shop'])
    expect(repos.steps.where).toBeUndefined()
    expect(repos.steps.orderBy.map(part => render(part).sql)).toEqual(['"reviewed_pull_requests"."repo_full_name" asc'])
  })

  it('returns the count of every tab and the total of the chosen one, with the same filters as the rows', async () => {
    respondWith({})

    const result = await listReviewedPullRequests({
      tab: 'closed',
      query: '#1284',
      repo: 'acme/shop',
      page: 3,
      pageSize: 20,
    })

    const [counts] = selectsOf('open')
    const [page] = selectsOf('hasCommitsSinceReview')

    expect(result).toMatchObject({ counts: COUNTS, total: 214, repos: ['acme/shop'] })
    expect(render(counts.steps.where).params).toEqual(['acme/shop', '%#1284%', 1284])
    expect(render(page.steps.where).params).toEqual(['open', 'acme/shop', '%#1284%', 1284])
    expect(render(page.steps.where).sql).toContain('"reviewed_pull_requests"."state" <> $1')
    expect(page.steps.limit).toBe(20)
    expect(page.steps.offset).toBe(40)
  })

  it('searches the title with the wildcards of the query escaped, and not the number when it is not one', async () => {
    respondWith({})

    await listReviewedPullRequests({ tab: 'all', query: '100%_off', repo: '', page: 1, pageSize: 20 })

    const [page] = selectsOf('hasCommitsSinceReview')
    const where = render(page.steps.where)

    expect(where.sql).toBe('"reviewed_pull_requests"."title" ilike $1')
    expect(where.params).toEqual(['%100\\%\\_off%'])
  })

  it('lists the pull requests with a review in progress first, then the latest ones', async () => {
    respondWith({})

    await listReviewedPullRequests({ tab: 'all', query: '', repo: '', page: 1, pageSize: 20 })

    const [page] = selectsOf('hasCommitsSinceReview')
    const [unfinishedFirst, latestFirst] = page.steps.orderBy.map(part => render(part))

    expect(unfinishedFirst.sql).toContain('"reviewed_pull_requests"."id" in (select "pr_reviews"."pull_request_id"')
    expect(unfinishedFirst.params).toEqual(['queued', 'running'])
    expect(latestFirst.sql).toContain(
      'coalesce("reviewed_pull_requests"."merged_at", "reviewed_pull_requests"."closed_at")'
    )
  })

  it('sums the findings with a thread of each pull request by severity and by answer, and counts the rest apart', async () => {
    const other = { ...PULL_REQUEST, id: 6, prNumber: 1290 }

    respondWith({
      pullRequests: [PULL_REQUEST, other],
      reviews: [review(1, 'done'), review(2, 'done', { textFindings: 2 }), review(3, 'done', { pullRequestId: 6 })],
      findingCounts: [
        findingCount({ severity: 'major', unanswered: 1 }),
        findingCount({ severity: 'minor', fixed: 2, declined: 1, inText: 1 }),
        findingCount({ severity: 'nit', inText: 2 }),
        findingCount({ pullRequestId: 6, severity: 'critical', closed_unanswered: 1 }),
      ],
    })

    const { pullRequests } = await listReviewedPullRequests({ tab: 'open', query: '', repo: '', page: 1, pageSize: 20 })

    expect(pullRequests[0].findings).toEqual({
      bySeverity: { critical: 0, major: 1, minor: 3, nit: 0 },
      byAnswer: { fixed: 2, declined: 1, closed_unanswered: 0, unanswered: 1 },
      inText: 5,
    })
    expect(pullRequests[1].findings).toEqual({
      bySeverity: { critical: 1, major: 0, minor: 0, nit: 0 },
      byAnswer: { fixed: 0, declined: 0, closed_unanswered: 1, unanswered: 0 },
      inText: 0,
    })
  })

  it('counts the findings of the whole page in one grouped query that never reads their text', async () => {
    const other = { ...PULL_REQUEST, id: 6, prNumber: 1290 }

    respondWith({ pullRequests: [PULL_REQUEST, other] })

    await listReviewedPullRequests({ tab: 'open', query: '', repo: '', page: 1, pageSize: 20 })

    const counting = selectsOf('inText')
    const [query] = counting
    const where = render(query.steps.where)
    const fields = renderedFields(query)

    expect(counting).toHaveLength(1)
    expect(where.params).toEqual([5, 6, 'thread', 'outside_diff', 'nitpick', 'inline_in_body'])
    expect(query.steps.groupBy.map(part => render(part.getSQL()).sql)).toEqual([
      '"pr_reviews"."pull_request_id"',
      '"pr_review_findings"."final_severity"',
    ])
    expect(render(query.fields.fixed).sql).toContain('"pr_review_findings"."fixed_checked_at" is not null')
    expect(render(query.fields.fixed).sql).toContain('"pr_review_findings"."placement" = ')
    expect(fields).not.toMatch(/"title"|"body"|"suggestion"|"evidence"/)
  })

  it('keeps only the pull requests with a finding of the chosen severity in a thread, in the counts and in the page', async () => {
    respondWith({})

    await listReviewedPullRequests({ tab: 'open', query: '', repo: '', severity: 'critical', page: 1, pageSize: 20 })

    const [counts] = selectsOf('open')
    const [page] = selectsOf('hasCommitsSinceReview')
    const countsWhere = render(counts.steps.where)
    const pageWhere = render(page.steps.where)

    expect(countsWhere.sql).toContain('"reviewed_pull_requests"."id" in (select "pr_reviews"."pull_request_id"')
    expect(countsWhere.params).toEqual(['thread', 'critical'])
    expect(pageWhere.params).toEqual(['open', 'thread', 'critical'])
  })

  it('skips the reviews query when the page is empty', async () => {
    respondWith({ pullRequests: [], counts: { open: 0, attention: 0, closed: 0, all: 0 } })

    const result = await listReviewedPullRequests({ tab: 'open', query: 'nothing', repo: '', page: 1, pageSize: 20 })

    expect(selectsOf('pullRequestId')).toHaveLength(0)
    expect(result).toEqual({
      pullRequests: [],
      counts: { open: 0, attention: 0, closed: 0, all: 0 },
      total: 0,
      repos: ['acme/shop'],
    })
  })

  describe('needs attention', () => {
    const NOW = new Date('2027-01-10T12:00:00Z')
    const ATTENTION = {
      noticeAt: new Date('2027-01-10T11:00:00Z'),
      findings: 1,
      bySeverity: { critical: 0, major: 1, minor: 0, nit: 0 },
      waitingSince: new Date('2027-01-09T10:00:00Z'),
      findingId: 31,
      hasFailed: false,
    }
    const ANSWERED = { ...PULL_REQUEST, id: 6, prNumber: 1285 }

    it('lists only the pull requests that need attention right now, each with its notice and the others with none', async () => {
      findNeedsAttention.mockResolvedValue(new Map([[5, ATTENTION]]))
      respondWith({ pullRequests: [PULL_REQUEST, ANSWERED] })

      const result = await listReviewedPullRequests({
        tab: 'attention',
        query: '',
        repo: '',
        page: 1,
        pageSize: 20,
        now: NOW,
      })

      const [page] = selectsOf('hasCommitsSinceReview')
      const where = render(page.steps.where)

      expect(findNeedsAttention).toHaveBeenCalledTimes(1)
      expect(findNeedsAttention).toHaveBeenCalledWith(NOW)
      expect(where.sql).toBe('"reviewed_pull_requests"."id" in ($1)')
      expect(where.params).toEqual([5])
      expect(result.pullRequests.map(pr => pr.attention)).toEqual([ATTENTION, null])
    })

    it('counts every pull request that needs attention in its tab whatever the filters, and pages through the ones that match', async () => {
      findNeedsAttention.mockResolvedValue(
        new Map([
          [5, ATTENTION],
          [8, ATTENTION],
          [9, ATTENTION],
        ])
      )
      respondWith({ counts: { open: 1, attention: 1, closed: 0, all: 1 } })

      const result = await listReviewedPullRequests({
        tab: 'attention',
        query: 'cart',
        repo: '',
        page: 1,
        pageSize: 20,
        now: NOW,
      })

      const [counts] = selectsOf('open')

      expect(result).toMatchObject({ counts: { open: 1, attention: 3, closed: 0, all: 1 }, total: 1 })
      expect(render(counts.fields.attention)).toMatchObject({
        sql: '(count(*) filter (where "reviewed_pull_requests"."id" in ($1, $2, $3)))::int',
        params: [5, 8, 9],
      })
      expect(render(counts.steps.where).params).toEqual(['%cart%'])
    })

    it('shows an empty tab when nothing needs attention', async () => {
      respondWith({ pullRequests: [], counts: { open: 3, attention: 0, closed: 0, all: 3 } })

      const result = await listReviewedPullRequests({
        tab: 'attention',
        query: '',
        repo: '',
        page: 1,
        pageSize: 20,
        now: NOW,
      })

      const [page] = selectsOf('hasCommitsSinceReview')

      expect(render(page.steps.where).sql).toBe('false')
      expect(result).toMatchObject({ counts: { attention: 0 }, total: 0 })
    })
  })
})

describe('findReview', () => {
  const ROW = {
    id: 40,
    status: 'running',
    reason: null,
    kind: 'review_requested',
    requestedBy: 'priya',
    requestedAt: ASKED,
    startedAt: STARTED,
    finishedAt: null,
    restarts: 0,
    step: 'finding',
    steps: [{ name: 'code', startedAt: '2026-12-31T10:03:00.000Z', durationMs: 4000, extra: AUTHOR }],
    passes: [
      {
        lens: 'correctness',
        part: 1,
        parts: 2,
        paths: ['src/cart.js'],
        status: 'running',
        startedAt: '2026-12-31T10:04:00.000Z',
        durationMs: null,
        proposed: null,
        author: AUTHOR,
      },
    ],
    checksDone: 0,
    checksTotal: 0,
    headSha: null,
    model: 'claude-haiku-5-5',
    approved: null,
    reviewUrl: null,
    repoFullName: 'acme/shop',
    prNumber: 12,
    title: 'Keep the cart scroll',
    changedFiles: 9,
    additions: 40,
    deletions: 12,
    state: 'open',
    prHeadSha: 'b71e04d',
  }

  it('returns null when there is no review with that id', async () => {
    expect(await findReview(99)).toBeNull()
  })

  it('says who moved the review up and who cancelled it', async () => {
    respond = () => [{ ...ROW, status: 'cancelled', reason: 'by_admin', movedUpBy: 'Lee Chen', cancelledBy: 'Ada' }]

    const review = await findReview(40)

    expect(review).toMatchObject({ reason: 'by_admin', movedUpBy: 'Lee Chen', cancelledBy: 'Ada' })
  })

  it('names nobody as who asked for a review that a push started', async () => {
    respond = () => [{ ...ROW, kind: 'synchronize', requestedBy: AUTHOR }]

    const review = await findReview(40)

    expect(review.requestedBy).toBeNull()
    expect(JSON.stringify(review)).not.toContain(AUTHOR)
  })

  it('returns the review with its steps and passes, and the head of the pull request as its commit while it runs', async () => {
    respond = () => [ROW]

    const review = await findReview(40)

    const [select] = calls

    expect(calls).toHaveLength(1)
    expect(render(select.steps.where).params).toEqual([40])
    expect(review).toMatchObject({
      id: 40,
      title: 'Keep the cart scroll',
      commit: 'b71e04d',
      changedFiles: 9,
      state: 'open',
    })
    expect(review.steps).toEqual([{ name: 'code', startedAt: '2026-12-31T10:03:00.000Z', durationMs: 4000 }])
    expect(review.passes).toEqual([
      {
        lens: 'correctness',
        part: 1,
        parts: 2,
        paths: ['src/cart.js'],
        status: 'running',
        startedAt: '2026-12-31T10:04:00.000Z',
        durationMs: null,
        proposed: null,
        wrappedUp: null,
        posted: null,
      },
    ])
    expect(review).toMatchObject({ result: null, gaps: null })
    expect(JSON.stringify(review)).not.toContain(AUTHOR)
    expect(review).not.toHaveProperty('prHeadSha')
  })

  it('adds to a done review what it proposed, discarded and posted, what each pass posted and its gaps, and what it used', async () => {
    const done = {
      ...ROW,
      status: 'done',
      headSha: 'a1b2c3d',
      source: { isPrHead: false, notReviewed: ['src/routes/orders.js'], recovered: false },
      inputTokens: 2_100_000,
      outputTokens: 38_000,
      cachedInputTokens: 1_848_000,
      standards: ['AGENTS.md', 'docs/css.md'],
      stories: [4120],
      passes: [
        { lens: 'overview', status: 'completed', proposed: null, wrappedUp: false },
        { lens: 'correctness', status: 'completed', proposed: 2, wrappedUp: true },
      ],
    }
    const findings = [
      { id: 1, title: 'Posted.', passPosition: 1, placement: 'thread', dropReason: null, checks: [] },
      { id: 2, title: 'Dropped.', passPosition: 1, placement: 'dropped', dropReason: 'rejected', checks: [] },
    ]
    respond = call => ('prHeadSha' in call.fields ? [done] : findings)

    const review = await findReview(40)

    expect(review).toMatchObject({
      inputTokens: 2_100_000,
      outputTokens: 38_000,
      cachedInputTokens: 1_848_000,
      standards: ['AGENTS.md', 'docs/css.md'],
      stories: [4120],
      result: { isKept: true, proposed: 2, inDiff: 1 },
      gaps: { codeSource: 'default_branch', notReviewed: ['src/routes/orders.js'] },
    })
    expect(review.passes.map(({ lens, wrappedUp, posted }) => [lens, wrappedUp, posted])).toEqual([
      ['overview', false, 0],
      ['correctness', true, 1],
    ])
    expect(review).not.toHaveProperty('source')
  })

  it('uses the reviewed commit once finished, and no commit for one that failed before knowing it', async () => {
    respond = () => [{ ...ROW, status: 'done', headSha: 'a1b2c3d' }]

    const done = await findReview(40)

    respond = () => [{ ...ROW, status: 'failed' }]

    const failed = await findReview(40)

    expect(done.commit).toBe('a1b2c3d')
    expect(failed.commit).toBeNull()
  })
})
