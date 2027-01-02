import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let calls = []
let unanswered = []
let failures = []
let counted = 0
let updated = []

function resultOf(call) {
  if (call.op === 'update') return updated
  if ('count' in call.fields) return [{ count: counted }]

  return 'findingId' in call.fields ? unanswered : failures
}

function makeChain(op, fields = {}) {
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
    innerJoin: () => chain,
    where: record('where'),
    set: record('set'),
    returning: record('returning'),
    then: (resolve, reject) => Promise.resolve(resultOf(call)).then(resolve, reject),
  }

  return chain
}

vi.mock('./index.js', () => ({
  getDb: () => ({ select: fields => makeChain('select', fields), update: () => makeChain('update') }),
}))

const { countNeedsAttention, dismissAttention, findNeedsAttention } = await import('./pr-review-attention.js')

const DIALECT = new PgDialect()
const PLACEHOLDER_RE = /\$(\d+)/g
const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS
const NOW = new Date('2027-01-10T12:00:00Z')
const NOW_SQL = `'${NOW.toISOString()}'`
const NO_SEVERITIES = { critical: 0, major: 0, minor: 0, nit: 0 }
const UNANSWERED_SQL =
  '"pr_review_findings"."placement" = \'thread\' and "pr_review_findings"."github_comment_id" is not null and ' +
  '"pr_reviews"."finished_at" is not null and "reviewed_pull_requests"."state" in (\'open\', \'merged\') and ' +
  'case when ("reviewed_pull_requests"."state" = \'open\' or ("reviewed_pull_requests"."state" = \'merged\' and ' +
  '"pr_review_findings"."final_severity" in (\'critical\', \'major\') and "pr_reviews"."recovered" = false and ' +
  '"pr_reviews"."text_findings" is null)) then ' +
  'case when "pr_review_findings"."fixed_checked_at" is not null then \'fixed\' else coalesce((' +
  'select "pr_review_finding_replies"."decision" from "pr_review_finding_replies" ' +
  'where "pr_review_finding_replies"."finding_id" = "pr_review_findings"."id" and "pr_review_finding_replies"."deleted_at" is null ' +
  'and "pr_review_finding_replies"."decision" in (\'fixed\', \'declined\') ' +
  'order by "pr_review_finding_replies"."github_created_at" desc, "pr_review_finding_replies"."id" desc limit 1), ' +
  "case when \"pr_review_findings\".\"thread_resolved_at\" is not null then 'closed_unanswered' else 'unanswered' end) end end = 'unanswered' and " +
  'not exists (select 1 from "pr_review_finding_replies" where "pr_review_finding_replies"."finding_id" = "pr_review_findings"."id" ' +
  'and "pr_review_finding_replies"."deleted_at" is null and "pr_review_finding_replies"."decision" is null ' +
  "and \"pr_review_finding_replies\".\"author_association\" in ('OWNER', 'MEMBER', 'COLLABORATOR'))"
const WAITED_SQL = '"pr_reviews"."finished_at" + interval \'24 hours\''
const DUE_SQL =
  'case when "reviewed_pull_requests"."state" = \'merged\' and "reviewed_pull_requests"."merged_at" is not null ' +
  `then least(${WAITED_SQL}, "reviewed_pull_requests"."merged_at") else ${WAITED_SQL} end`
const LAST_FAILED_SQL =
  '"pr_reviews"."status" = \'failed\' and "reviewed_pull_requests"."state" in (\'open\', \'merged\') and ' +
  '("reviewed_pull_requests"."state" = \'open\' or ("pr_reviews"."recovered" = false and "pr_reviews"."text_findings" is null)) and ' +
  'not exists (select 1 from "pr_reviews" "other_reviews" where "other_reviews"."pull_request_id" = "pr_reviews"."pull_request_id" ' +
  'and "other_reviews"."status" <> \'cancelled\' and ("other_reviews"."status" in (\'queued\', \'running\') or ' +
  '("other_reviews"."requested_at" > "pr_reviews"."requested_at" or ' +
  '("other_reviews"."requested_at" = "pr_reviews"."requested_at" and "other_reviews"."id" > "pr_reviews"."id"))))'
const FAILED_AT_SQL = 'coalesce("pr_reviews"."finished_at", "pr_reviews"."requested_at")'

function before(ms) {
  return new Date(NOW.getTime() - ms)
}

function after(ms) {
  return new Date(NOW.getTime() + ms)
}

function finding(findingId, fields = {}) {
  const publishedAt = fields.publishedAt ?? before(2 * DAY_MS)

  return {
    pullRequestId: 5,
    dismissedUntil: null,
    findingId,
    severity: 'major',
    publishedAt,
    dueAt: new Date(publishedAt.getTime() + DAY_MS),
    ...fields,
  }
}

function literal(value) {
  if (value instanceof Date) return `'${value.toISOString()}'`
  if (typeof value === 'string') return `'${value}'`

  return String(value)
}

function render(fragment) {
  return DIALECT.sqlToQuery(fragment)
}

function whereOf(key) {
  const { sql, params } = DIALECT.sqlToQuery(calls.find(call => key in call.fields).steps.where)

  return sql.replace(PLACEHOLDER_RE, (_, index) => literal(params[Number(index) - 1]))
}

beforeEach(() => {
  calls = []
  unanswered = []
  failures = []
  counted = 0
  updated = []
})

describe('findNeedsAttention', () => {
  it('reads the threaded findings still without an answer, with no reply being read, that reached a day since their review was posted or the merge of their pull request', async () => {
    await findNeedsAttention(NOW)

    expect(whereOf('findingId')).toBe(`((${UNANSWERED_SQL}) and ${DUE_SQL} <= ${NOW_SQL})`)
  })

  it('reads the last failed review of each open pull request, and of a merged one when no recovery from github completed it, up to now', async () => {
    await findNeedsAttention(NOW)

    expect(whereOf('failedAt')).toBe(`((${LAST_FAILED_SQL}) and ${FAILED_AT_SQL} <= ${NOW_SQL})`)
  })

  it('gives notice for the last review of a pull request from the moment it failed', async () => {
    failures = [{ pullRequestId: 7, dismissedUntil: null, failedAt: before(HOUR_MS) }]

    const attention = await findNeedsAttention(NOW)

    expect(attention.get(7)).toEqual({
      noticeAt: before(HOUR_MS),
      findings: 0,
      bySeverity: NO_SEVERITIES,
      waitingSince: null,
      findingId: null,
      hasFailed: true,
    })
  })

  it('gives one notice per pull request, with its findings by severity, the most severe and oldest one to open, the oldest wait and the latest moment something gave notice', async () => {
    unanswered = [
      finding(10, { severity: 'minor', publishedAt: before(3 * DAY_MS) }),
      finding(12, { severity: 'critical', publishedAt: before(2 * DAY_MS) }),
      finding(11, { severity: 'critical', publishedAt: before(2 * DAY_MS) }),
      finding(13, { severity: 'critical', publishedAt: before(DAY_MS + HOUR_MS) }),
      finding(14, { severity: null, publishedAt: before(2 * DAY_MS) }),
      finding(20, { pullRequestId: 6, severity: 'major', publishedAt: before(5 * HOUR_MS), dueAt: before(HOUR_MS) }),
    ]
    failures = [{ pullRequestId: 5, dismissedUntil: null, failedAt: before(2 * HOUR_MS) }]

    const attention = await findNeedsAttention(NOW)

    expect([...attention.keys()]).toEqual([5, 6])
    expect(attention.get(5)).toEqual({
      noticeAt: before(HOUR_MS),
      findings: 5,
      bySeverity: { critical: 3, major: 0, minor: 1, nit: 0 },
      waitingSince: before(3 * DAY_MS),
      findingId: 11,
      hasFailed: true,
    })
    expect(attention.get(6)).toMatchObject({ noticeAt: before(HOUR_MS), findings: 1, findingId: 20, hasFailed: false })
  })

  it('finds nothing to pay attention to when every finding has an answer and no review failed', async () => {
    const attention = await findNeedsAttention(NOW)

    expect(attention.size).toBe(0)
  })

  describe('after a dismiss', () => {
    const DISMISSED_UNTIL = before(DAY_MS)

    it('keeps the notice away while nothing gave notice after the moment that was dismissed', async () => {
      unanswered = [
        finding(1, { pullRequestId: 5, publishedAt: before(2 * DAY_MS), dismissedUntil: DISMISSED_UNTIL }),
        finding(2, { pullRequestId: 6, publishedAt: before(3 * DAY_MS), dismissedUntil: DISMISSED_UNTIL }),
      ]

      const attention = await findNeedsAttention(NOW)

      expect(attention.size).toBe(0)
    })

    it('brings the notice back when a finding reaches its day after it, telling about every finding still waiting', async () => {
      unanswered = [
        finding(1, { publishedAt: before(2 * DAY_MS), dismissedUntil: DISMISSED_UNTIL }),
        finding(2, { publishedAt: before(DAY_MS + HOUR_MS), dismissedUntil: DISMISSED_UNTIL }),
      ]

      const attention = await findNeedsAttention(NOW)

      expect(attention.get(5)).toMatchObject({
        noticeAt: before(HOUR_MS),
        findings: 2,
        waitingSince: before(2 * DAY_MS),
      })
    })

    it('brings the notice back when a review fails after it', async () => {
      failures = [{ pullRequestId: 5, dismissedUntil: DISMISSED_UNTIL, failedAt: before(HOUR_MS) }]

      const attention = await findNeedsAttention(NOW)

      expect(attention.get(5)).toMatchObject({ noticeAt: before(HOUR_MS), hasFailed: true })
    })

    it('brings the notice back when the pull request is merged with a critical or major finding that had not given notice yet, and not for one that had', async () => {
      unanswered = [
        finding(1, { pullRequestId: 5, publishedAt: before(3 * DAY_MS), dismissedUntil: DISMISSED_UNTIL }),
        finding(2, { pullRequestId: 6, publishedAt: before(3 * DAY_MS), dismissedUntil: DISMISSED_UNTIL }),
        finding(3, {
          pullRequestId: 6,
          severity: 'critical',
          publishedAt: before(2 * HOUR_MS),
          dueAt: before(HOUR_MS),
          dismissedUntil: DISMISSED_UNTIL,
        }),
      ]

      const attention = await findNeedsAttention(NOW)

      expect([...attention.keys()]).toEqual([6])
      expect(attention.get(6)).toMatchObject({ noticeAt: before(HOUR_MS), findings: 2, findingId: 3 })
    })
  })
})

describe('the moment each rule gives notice', () => {
  const LISTS = ['findingId', 'failedAt']

  it('gives notice for a finding 24 hours after its review was posted, from that very moment and not 1 ms before', async () => {
    await findNeedsAttention(NOW)
    await countNeedsAttention(NOW)

    for (const key of ['findingId', 'count']) {
      expect(whereOf(key)).toContain(`else "pr_reviews"."finished_at" + interval '24 hours' end <= ${NOW_SQL}`)
    }
  })

  it('gives notice for a critical or major finding of a merged pull request from the merge when it comes before its day, and not 1 ms before', async () => {
    await findNeedsAttention(NOW)
    await countNeedsAttention(NOW)

    for (const key of ['findingId', 'count']) {
      expect(whereOf(key)).toContain(
        'case when "reviewed_pull_requests"."state" = \'merged\' and "reviewed_pull_requests"."merged_at" is not null ' +
          'then least("pr_reviews"."finished_at" + interval \'24 hours\', "reviewed_pull_requests"."merged_at")'
      )
    }
  })

  it('gives notice for a failed review from the moment it failed, and not 1 ms before', async () => {
    await findNeedsAttention(NOW)
    await countNeedsAttention(NOW)

    for (const key of ['failedAt', 'count']) {
      expect(whereOf(key)).toContain(`coalesce("pr_reviews"."finished_at", "pr_reviews"."requested_at") <= ${NOW_SQL}`)
    }
  })

  it('asks for the moment it is given, so what is due 1 ms later gives notice then', async () => {
    const later = after(1)

    await findNeedsAttention(later)

    for (const key of LISTS) {
      expect(whereOf(key)).toMatch(new RegExp(` <= '${later.toISOString()}'\\)$`))
    }
  })
})

describe('countNeedsAttention', () => {
  it('counts in one query the pull requests with a finding or a failed review that gives notice, by the same rules as the list', async () => {
    counted = 3

    const count = await countNeedsAttention(NOW)

    expect(count).toBe(3)
    expect(calls).toHaveLength(1)
    const noticeAt =
      'greatest(' +
      `(select max(${DUE_SQL}) from "pr_review_findings" inner join "pr_reviews" on "pr_reviews"."id" = "pr_review_findings"."review_id" ` +
      `where "pr_reviews"."pull_request_id" = "reviewed_pull_requests"."id" and (${UNANSWERED_SQL}) and ${DUE_SQL} <= ${NOW_SQL}), ` +
      `(select max(${FAILED_AT_SQL}) from "pr_reviews" where "pr_reviews"."pull_request_id" = "reviewed_pull_requests"."id" ` +
      `and (${LAST_FAILED_SQL}) and ${FAILED_AT_SQL} <= ${NOW_SQL}))`

    expect(whereOf('count')).toBe(
      `("reviewed_pull_requests"."state" in ('open', 'merged') and ${noticeAt} is not null and ` +
        `("reviewed_pull_requests"."attention_dismissed_until" is null or ${noticeAt} > "reviewed_pull_requests"."attention_dismissed_until"))`
    )
  })
})

describe('dismissAttention', () => {
  const ADDRESS = { repoFullName: 'acme/shop', prNumber: 12 }
  const UNTIL = new Date('2027-01-10T11:00:00Z')

  it('keeps the latest moment dismissed and who dismissed it, never moving back a later dismiss', async () => {
    updated = [{ id: 5 }]

    const isDismissed = await dismissAttention(ADDRESS, { until: UNTIL, by: 'Ada Lovelace' })

    const [update] = calls
    const by = render(update.steps.set.attentionDismissedBy)

    expect(isDismissed).toBe(true)
    expect(by.sql).toBe(
      'case when ("reviewed_pull_requests"."attention_dismissed_until" is null or ' +
        '"reviewed_pull_requests"."attention_dismissed_until" < $1) then $2 else "reviewed_pull_requests"."attention_dismissed_by" end'
    )
    expect(by.params).toEqual([UNTIL, 'Ada Lovelace'])
    expect(render(update.steps.set.attentionDismissedUntil)).toMatchObject({
      sql: 'greatest("reviewed_pull_requests"."attention_dismissed_until", $1)',
      params: [UNTIL],
    })
    expect(render(update.steps.where)).toMatchObject({
      sql: '("reviewed_pull_requests"."repo_full_name" = $1 and "reviewed_pull_requests"."pr_number" = $2)',
      params: ['acme/shop', 12],
    })
  })

  it('says nothing was dismissed when there is no such pull request', async () => {
    const isDismissed = await dismissAttention(ADDRESS, { until: UNTIL, by: 'Ada Lovelace' })

    expect(isDismissed).toBe(false)
  })
})
