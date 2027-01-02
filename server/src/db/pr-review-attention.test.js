import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let calls = []
let unanswered = []
let failures = []

function makeChain(fields) {
  const call = { fields, steps: {} }

  calls.push(call)

  function record(name) {
    return value => {
      call.steps[name] = value

      return chain
    }
  }

  const chain = {
    from: record('from'),
    innerJoin: () => chain,
    where: record('where'),
    then: (resolve, reject) => Promise.resolve('findingId' in fields ? unanswered : failures).then(resolve, reject),
  }

  return chain
}

vi.mock('./index.js', () => ({ getDb: () => ({ select: makeChain }) }))

const { findNeedsAttention } = await import('./pr-review-attention.js')

const DIALECT = new PgDialect()
const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS
const NOW = new Date('2027-01-10T12:00:00Z')
const NO_SEVERITIES = { critical: 0, major: 0, minor: 0, nit: 0 }

function before(ms) {
  return new Date(NOW.getTime() - ms)
}

function after(ms) {
  return new Date(NOW.getTime() + ms)
}

function finding(findingId, fields = {}) {
  return {
    pullRequestId: 5,
    state: 'open',
    mergedAt: null,
    findingId,
    severity: 'major',
    publishedAt: before(2 * DAY_MS),
    ...fields,
  }
}

function whereOf(key) {
  return DIALECT.sqlToQuery(calls.find(call => key in call.fields).steps.where)
}

beforeEach(() => {
  calls = []
  unanswered = []
  failures = []
})

describe('findNeedsAttention', () => {
  it('reads only threaded findings that can be answered, of a posted review, in an open pull request or in a merged one when they are critical or major and no recovery from github brought them, still without an answer and with no reply being read', async () => {
    await findNeedsAttention(NOW)

    const { sql, params } = whereOf('findingId')

    expect(sql).toBe(
      '("pr_review_findings"."placement" = $1 and "pr_review_findings"."github_comment_id" is not null and ' +
        '"pr_reviews"."finished_at" is not null and "reviewed_pull_requests"."state" in ($2, $3) and ' +
        'case when ("reviewed_pull_requests"."state" = $4 or ("reviewed_pull_requests"."state" = $5 and ' +
        '"pr_review_findings"."final_severity" in ($6, $7) and "pr_reviews"."recovered" = $8 and ' +
        '"pr_reviews"."text_findings" is null)) then ' +
        'case when "pr_review_findings"."fixed_checked_at" is not null then $9 else coalesce((' +
        'select "pr_review_finding_replies"."decision" from "pr_review_finding_replies" ' +
        'where "pr_review_finding_replies"."finding_id" = "pr_review_findings"."id" and "pr_review_finding_replies"."deleted_at" is null ' +
        'and "pr_review_finding_replies"."decision" in ($10, $11) ' +
        'order by "pr_review_finding_replies"."github_created_at" desc, "pr_review_finding_replies"."id" desc limit 1), ' +
        'case when "pr_review_findings"."thread_resolved_at" is not null then $12 else $13 end) end end = $14 and ' +
        'not exists (select 1 from "pr_review_finding_replies" where "pr_review_finding_replies"."finding_id" = "pr_review_findings"."id" ' +
        'and "pr_review_finding_replies"."deleted_at" is null and "pr_review_finding_replies"."decision" is null ' +
        'and "pr_review_finding_replies"."author_association" in ($15, $16, $17)))'
    )
    expect(params).toEqual([
      'thread',
      'open',
      'merged',
      'open',
      'merged',
      'critical',
      'major',
      false,
      'fixed',
      'fixed',
      'declined',
      'closed_unanswered',
      'unanswered',
      'unanswered',
      'OWNER',
      'MEMBER',
      'COLLABORATOR',
    ])
  })

  it('reads the failed reviews of open and merged pull requests with no other review waiting, running or asked after them, cancelled ones aside', async () => {
    await findNeedsAttention(NOW)

    const { sql, params } = whereOf('failedAt')

    expect(sql).toBe(
      '("pr_reviews"."status" = $1 and "reviewed_pull_requests"."state" in ($2, $3) and ' +
        'not exists (select 1 from "pr_reviews" "other_reviews" where "other_reviews"."pull_request_id" = "pr_reviews"."pull_request_id" ' +
        'and "other_reviews"."status" <> $4 and ("other_reviews"."status" in ($5, $6) or ' +
        '("other_reviews"."requested_at" > "pr_reviews"."requested_at" or ' +
        '("other_reviews"."requested_at" = "pr_reviews"."requested_at" and "other_reviews"."id" > "pr_reviews"."id")))))'
    )
    expect(params).toEqual(['failed', 'open', 'merged', 'cancelled', 'queued', 'running'])
  })

  it('gives notice for a finding of an open pull request 24 hours after its review was posted, not a moment before', async () => {
    unanswered = [
      finding(1, { pullRequestId: 5, publishedAt: before(DAY_MS - 1) }),
      finding(2, { pullRequestId: 6, publishedAt: before(DAY_MS + 1) }),
    ]

    const attention = await findNeedsAttention(NOW)

    expect([...attention.keys()]).toEqual([6])
    expect(attention.get(6).noticeAt).toEqual(before(1))
    expect((await findNeedsAttention(after(1))).has(5)).toBe(true)
  })

  it('gives notice for a critical or major finding of a merged pull request from the merge, without waiting a day', async () => {
    unanswered = [finding(1, { state: 'merged', mergedAt: before(HOUR_MS), publishedAt: before(2 * HOUR_MS) })]

    const attention = await findNeedsAttention(NOW)

    expect(attention.get(5)).toMatchObject({ noticeAt: before(HOUR_MS), findings: 1 })
    expect((await findNeedsAttention(before(HOUR_MS + 1))).size).toBe(0)
  })

  it('keeps the moment a finding first gave notice when its pull request is merged after it', async () => {
    unanswered = [finding(1, { state: 'merged', mergedAt: before(HOUR_MS), publishedAt: before(3 * DAY_MS) })]

    const attention = await findNeedsAttention(NOW)

    expect(attention.get(5).noticeAt).toEqual(before(2 * DAY_MS))
  })

  it('gives notice for the last review of a pull request from the moment it failed', async () => {
    failures = [{ pullRequestId: 7, failedAt: NOW }]

    const attention = await findNeedsAttention(NOW)

    expect(attention.get(7)).toEqual({
      noticeAt: NOW,
      findings: 0,
      bySeverity: NO_SEVERITIES,
      waitingSince: null,
      findingId: null,
      hasFailed: true,
    })
    expect((await findNeedsAttention(before(1))).size).toBe(0)
  })

  it('gives one notice per pull request, with its findings by severity, the most severe and oldest one to open, the oldest wait and the latest moment something gave notice', async () => {
    unanswered = [
      finding(10, { severity: 'minor', publishedAt: before(3 * DAY_MS) }),
      finding(12, { severity: 'critical', publishedAt: before(2 * DAY_MS) }),
      finding(11, { severity: 'critical', publishedAt: before(2 * DAY_MS) }),
      finding(13, { severity: 'critical', publishedAt: before(DAY_MS + HOUR_MS) }),
      finding(14, { severity: null, publishedAt: before(2 * DAY_MS) }),
      finding(15, { severity: 'major', publishedAt: before(HOUR_MS) }),
    ]
    failures = [{ pullRequestId: 5, failedAt: before(2 * HOUR_MS) }]

    const attention = await findNeedsAttention(NOW)

    expect([...attention.keys()]).toEqual([5])
    expect(attention.get(5)).toEqual({
      noticeAt: before(HOUR_MS),
      findings: 5,
      bySeverity: { critical: 3, major: 0, minor: 1, nit: 0 },
      waitingSince: before(3 * DAY_MS),
      findingId: 11,
      hasFailed: true,
    })
  })

  it('finds nothing to pay attention to when every finding has an answer and no review failed', async () => {
    const attention = await findNeedsAttention(NOW)

    expect(attention.size).toBe(0)
  })
})
