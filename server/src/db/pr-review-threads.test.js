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
    innerJoin: record('innerJoin'),
    where: record('where'),
    orderBy: record('orderBy'),
    for: record('for'),
    set: record('set'),
    values: record('values'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  selectDistinct: () => makeChain('selectDistinct'),
  update: table => makeChain('update', table),
  insert: table => makeChain('insert', table),
  transaction: work => work(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { listThreadedFindings, listWatchedPullRequests, saveThreadReading } = await import('./pr-review-threads.js')
const { prReviewFindingReplies, prReviewFindings, reviewedPullRequests } = await import('./schema.js')

const DIALECT = new PgDialect()
const READ_AT = new Date('2027-01-01T10:00:00Z')
const EARLIER = new Date('2027-01-01T09:50:00Z')
const LATER = new Date('2027-01-01T10:10:00Z')

function render(fragment) {
  return DIALECT.sqlToQuery(fragment)
}

function callsOf(op, table) {
  return calls.filter(call => call.op === op && (!table || call.table === table))
}

function reply(githubCommentId, overrides = {}) {
  return {
    githubCommentId,
    author: 'dev',
    body: 'Fixed.',
    url: `https://github.com/acme/shop/pull/7#discussion_r${githubCommentId}`,
    githubCreatedAt: EARLIER,
    githubUpdatedAt: EARLIER,
    deletedAt: null,
    ...overrides,
  }
}

function findingThread(findingId, overrides = {}) {
  return {
    findingId,
    threadId: `PRRT_${findingId}`,
    isResolved: false,
    resolvedBy: null,
    hasAllComments: true,
    replies: [],
    ...overrides,
  }
}

beforeEach(() => {
  results = []
  calls = []
})

describe('listWatchedPullRequests', () => {
  it('watches the open PRs with a finding neither checked as fixed nor fixed or declined by its last deciding live reply, and the closed ones not read since they closed', async () => {
    results = [[{ id: 5, repoFullName: 'acme/shop', prNumber: 7 }]]

    const watched = await listWatchedPullRequests()
    const { sql, params } = render(callsOf('selectDistinct')[0].steps.where)

    expect(watched).toEqual([{ id: 5, repoFullName: 'acme/shop', prNumber: 7 }])
    expect(sql).toBe(
      '("pr_review_findings"."github_comment_id" is not null and ((' +
        '"reviewed_pull_requests"."state" = $1 and ' +
        'case when "pr_review_findings"."fixed_checked_at" is not null then $2 else coalesce((' +
        'select "pr_review_finding_replies"."decision" from "pr_review_finding_replies" ' +
        'where "pr_review_finding_replies"."finding_id" = "pr_review_findings"."id" and "pr_review_finding_replies"."deleted_at" is null ' +
        'and "pr_review_finding_replies"."decision" in ($3, $4) ' +
        'order by "pr_review_finding_replies"."github_created_at" desc, "pr_review_finding_replies"."id" desc limit 1), ' +
        'case when "pr_review_findings"."thread_resolved_at" is not null then $5 else $6 end) end not in ($7, $8)) or (' +
        '"reviewed_pull_requests"."state" <> $9 and ("reviewed_pull_requests"."threads_read_at" is null or ' +
        '"reviewed_pull_requests"."threads_read_at" < "reviewed_pull_requests"."closed_at"))))'
    )
    expect(params).toEqual([
      'open',
      'fixed',
      'fixed',
      'declined',
      'closed_unanswered',
      'unanswered',
      'fixed',
      'declined',
      'open',
    ])
  })
})

describe('listThreadedFindings', () => {
  it('lists the findings of the PR that have a GitHub comment, with their thread when known', async () => {
    results = [[{ id: 31, githubCommentId: '4224005529', githubThreadId: null }]]

    const findings = await listThreadedFindings(5)
    const { sql, params } = render(callsOf('select')[0].steps.where)

    expect(findings).toEqual([{ id: 31, githubCommentId: '4224005529', githubThreadId: null }])
    expect(sql).toBe('("pr_reviews"."pull_request_id" = $1 and "pr_review_findings"."github_comment_id" is not null)')
    expect(params).toEqual([5])
  })
})

describe('saveThreadReading', () => {
  it('locks the PR and drops a reading older than the one it already saved', async () => {
    results = [[{ threadsReadAt: LATER }]]

    await saveThreadReading(5, { readAt: READ_AT, findingThreads: [findingThread(31, { isResolved: true })] })

    const [lock] = callsOf('select')

    expect(lock.steps.for).toBe('update')
    expect(render(lock.steps.where).params).toEqual([5])
    expect(callsOf('update')).toHaveLength(0)
    expect(callsOf('insert')).toHaveLength(0)
  })

  it('saves a thread closed without a reply with who closed it and when Soporti first saw it closed', async () => {
    results = [[{ threadsReadAt: EARLIER }]]

    await saveThreadReading(5, {
      readAt: READ_AT,
      findingThreads: [findingThread(31, { isResolved: true, resolvedBy: 'dev' })],
    })

    const [thread] = callsOf('update', prReviewFindings)
    const [pull] = callsOf('update', reviewedPullRequests)

    expect(thread.steps.set.threadResolvedBy).toBe('dev')
    expect(render(thread.steps.set.threadResolvedAt)).toMatchObject({
      sql: 'coalesce("pr_review_findings"."thread_resolved_at", $1)',
      params: [READ_AT],
    })
    expect(render(thread.steps.set.githubThreadId)).toMatchObject({
      sql: 'coalesce("pr_review_findings"."github_thread_id", $1)',
      params: ['PRRT_31'],
    })
    expect(render(thread.steps.where).params).toEqual([31])
    expect(callsOf('insert')).toHaveLength(0)
    expect(pull.steps.set).toEqual({ threadsReadAt: READ_AT })
    expect(render(pull.steps.where).params).toEqual([5])
  })

  it('clears who closed a thread and when once it is reopened', async () => {
    results = [[{ threadsReadAt: null }]]

    await saveThreadReading(5, { readAt: READ_AT, findingThreads: [findingThread(31)] })

    const [thread] = callsOf('update', prReviewFindings)

    expect(thread.steps.set.threadResolvedBy).toBeNull()
    expect(thread.steps.set.threadResolvedAt).toBeNull()
  })

  it('saves the replies a lost event missed under their finding and marks deleted the stored ones a whole thread no longer has', async () => {
    results = [[{ threadsReadAt: EARLIER }]]

    await saveThreadReading(5, {
      readAt: READ_AT,
      findingThreads: [
        findingThread(31, { replies: [reply('4224005530')] }),
        findingThread(32, { hasAllComments: false, replies: [reply('4224005540')] }),
      ],
    })

    const [inserted] = callsOf('insert', prReviewFindingReplies)
    const [deleted] = callsOf('update', prReviewFindingReplies)
    const { sql, params } = render(deleted.steps.where)

    expect(inserted.steps.values).toEqual([
      { ...reply('4224005530'), findingId: 31 },
      { ...reply('4224005540'), findingId: 32 },
    ])
    expect(inserted.steps.onConflictDoUpdate.target).toBe(prReviewFindingReplies.githubCommentId)
    expect(deleted.steps.set.deletedAt).toBe(READ_AT)
    expect(sql).toBe(
      '("pr_review_finding_replies"."finding_id" in ($1) and "pr_review_finding_replies"."deleted_at" is null and ' +
        '"pr_review_finding_replies"."created_at" < $2 and "pr_review_finding_replies"."github_comment_id" not in ($3))'
    )
    expect(params).toEqual([31, READ_AT.toISOString(), '4224005530'])
  })

  it('marks deleted every reply of a whole thread that has none left, so its finding is unanswered again', async () => {
    results = [[{ threadsReadAt: EARLIER }]]

    await saveThreadReading(5, { readAt: READ_AT, findingThreads: [findingThread(31)] })

    const [deleted] = callsOf('update', prReviewFindingReplies)
    const { sql, params } = render(deleted.steps.where)

    expect(callsOf('insert')).toHaveLength(0)
    expect(sql).toBe(
      '("pr_review_finding_replies"."finding_id" in ($1) and "pr_review_finding_replies"."deleted_at" is null and ' +
        '"pr_review_finding_replies"."created_at" < $2 and true)'
    )
    expect(params).toEqual([31, READ_AT.toISOString()])
  })

  it('marks nothing deleted when no thread came back with all its comments', async () => {
    results = [[{ threadsReadAt: EARLIER }]]

    await saveThreadReading(5, { readAt: READ_AT, findingThreads: [findingThread(31, { hasAllComments: false })] })

    expect(callsOf('update', prReviewFindingReplies)).toHaveLength(0)
    expect(callsOf('update', reviewedPullRequests)).toHaveLength(1)
  })

  it('saves nothing for a PR it does not store', async () => {
    results = [[]]

    await saveThreadReading(5, { readAt: READ_AT, findingThreads: [findingThread(31)] })

    expect(callsOf('update')).toHaveLength(0)
  })
})
