import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let results = []
let calls = []

function makeChain(op, table) {
  const call = { op, table, steps: {} }

  calls.push(call)

  function record(name) {
    return (...values) => {
      call.steps[name] = values.length > 1 ? values : values[0]

      return chain
    }
  }

  const chain = {
    from: record('from'),
    innerJoin: record('innerJoin'),
    where: record('where'),
    orderBy: record('orderBy'),
    limit: record('limit'),
    for: record('for'),
    set: record('set'),
    returning: record('returning'),
    values: record('values'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
  update: table => makeChain('update', table),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { claimUnreadReply, loadReplyConversation, saveFindingReply, saveReplyDecision } =
  await import('./pr-review-finding-replies.js')
const { prReviewFindingReplies } = await import('./schema.js')

const DIALECT = new PgDialect()
const REPLY = {
  githubCommentId: '4224005530',
  author: 'dev',
  authorAssociation: 'MEMBER',
  body: 'Fixed in the next commit.',
  url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
  githubCreatedAt: new Date('2027-01-01T09:30:00Z'),
  githubUpdatedAt: new Date('2027-01-01T09:30:00Z'),
  deletedAt: null,
}

const LEASE_CUTOFF = new Date('2027-01-01T09:55:00Z')

function render(fragment) {
  return DIALECT.sqlToQuery(fragment).sql
}

function params(fragment) {
  return DIALECT.sqlToQuery(fragment).params
}

function callsOf(op) {
  return calls.filter(call => call.op === op)
}

beforeEach(() => {
  results = []
  calls = []
})

describe('saveFindingReply', () => {
  it('saves the reply under the finding whose GitHub comment it answers, matched as text', async () => {
    results = [[{ id: 31 }]]

    const isSaved = await saveFindingReply('4224005529', REPLY)

    const [lookup] = callsOf('select')
    const [inserted] = callsOf('insert')

    expect(isSaved).toBe(true)
    expect(DIALECT.sqlToQuery(lookup.steps.where).params).toEqual(['4224005529'])
    expect(lookup.steps.limit).toBe(1)
    expect(inserted.table).toBe(prReviewFindingReplies)
    expect(inserted.steps.values).toEqual([{ ...REPLY, findingId: 31 }])
    expect(inserted.steps.onConflictDoUpdate.target).toBe(prReviewFindingReplies.githubCommentId)
  })

  it('saves nothing when the comment it answers is not one of Soporti findings', async () => {
    results = [[]]

    const isSaved = await saveFindingReply('4224009999', REPLY)

    expect(isSaved).toBe(false)
    expect(callsOf('insert')).toHaveLength(0)
  })

  it('never brings a deleted reply back and keeps the deletion time it already had', async () => {
    results = [[{ id: 31 }]]

    await saveFindingReply('4224005529', REPLY)

    const { set } = callsOf('insert')[0].steps.onConflictDoUpdate

    expect(render(set.deletedAt)).toBe('coalesce("pr_review_finding_replies"."deleted_at", excluded.deleted_at)')
  })

  it('only takes the text of a version GitHub edited at the same time or later than the stored one', async () => {
    results = [[{ id: 31 }]]

    await saveFindingReply('4224005529', REPLY)

    const { set } = callsOf('insert')[0].steps.onConflictDoUpdate

    expect(render(set.body)).toBe(
      'case when excluded.github_updated_at >= "pr_review_finding_replies"."github_updated_at" then excluded.body else "pr_review_finding_replies"."body" end'
    )
    expect(render(set.githubUpdatedAt)).toBe(
      'greatest(excluded.github_updated_at, "pr_review_finding_replies"."github_updated_at")'
    )
  })

  it('forgets what it decided about a reply, and its attempts, when an edit changed its text, so it is read again', async () => {
    results = [[{ id: 31 }]]

    await saveFindingReply('4224005529', REPLY)

    const { set } = callsOf('insert')[0].steps.onConflictDoUpdate
    const newText =
      'excluded.github_updated_at >= "pr_review_finding_replies"."github_updated_at" and excluded.body is distinct from "pr_review_finding_replies"."body"'

    expect(render(set.decision)).toBe(`case when ${newText} then null else "pr_review_finding_replies"."decision" end`)
    expect(render(set.readStartedAt)).toBe(
      `case when ${newText} then null else "pr_review_finding_replies"."read_started_at" end`
    )
    expect(render(set.readAttempts)).toBe(
      `case when ${newText} then 0 else "pr_review_finding_replies"."read_attempts" end`
    )
  })

  it('keeps the author association it knew when a reading brings none', async () => {
    results = [[{ id: 31 }]]

    await saveFindingReply('4224005529', REPLY)

    const { set } = callsOf('insert')[0].steps.onConflictDoUpdate

    expect(render(set.authorAssociation)).toBe(
      'coalesce(excluded.author_association, "pr_review_finding_replies"."author_association")'
    )
  })
})

describe('claimUnreadReply', () => {
  it('claims an undecided live reply of an owner, member or collaborator, never read or whose last read started before the cutoff, skipping the ones another process holds', async () => {
    const claimed = { id: 61, findingId: 31, githubCommentId: '4224005530', author: 'dev', body: 'Done in 8c1f2ab.' }
    results = [[{ ...claimed, githubCreatedAt: REPLY.githubCreatedAt }]]

    const reply = await claimUnreadReply(LEASE_CUTOFF)

    const [pick] = callsOf('select')
    const [claim] = callsOf('update')

    expect(reply).toEqual({ ...claimed, githubCreatedAt: REPLY.githubCreatedAt })
    expect(render(pick.steps.where)).toBe(
      '("pr_review_finding_replies"."decision" is null and "pr_review_finding_replies"."deleted_at" is null and ' +
        '"pr_review_finding_replies"."author_association" in ($1, $2, $3) and ' +
        '("pr_review_finding_replies"."read_started_at" is null or "pr_review_finding_replies"."read_started_at" < $4))'
    )
    expect(params(pick.steps.where)).toEqual(['OWNER', 'MEMBER', 'COLLABORATOR', LEASE_CUTOFF.toISOString()])
    expect(pick.steps.limit).toBe(1)
    expect(pick.steps.for).toEqual(['update', { skipLocked: true }])
    expect(claim.table).toBe(prReviewFindingReplies)
    expect(claim.steps.set.readStartedAt).toEqual(expect.any(Date))
    expect(render(claim.steps.set.readAttempts)).toBe('"pr_review_finding_replies"."read_attempts" + 1')
  })

  it('retries a reply whose read failed ahead of the unread ones for three attempts, then behind them, newest unread first', async () => {
    results = [[]]

    await claimUnreadReply(LEASE_CUTOFF)

    const [pick] = callsOf('select')
    const [retriedThenUnread] = pick.steps.orderBy

    expect(render(retriedThenUnread)).toBe(
      'case when "pr_review_finding_replies"."read_attempts" = 0 then 1 when "pr_review_finding_replies"."read_attempts" < $1 then 0 else 2 end'
    )
    expect(params(retriedThenUnread)).toEqual([3])
    expect(pick.steps.orderBy.slice(1).map(render)).toEqual([
      '"pr_review_finding_replies"."read_started_at" asc nulls first',
      '"pr_review_finding_replies"."github_created_at" desc',
    ])
  })

  it('claims nothing when every reply is read or being read', async () => {
    results = [[]]

    expect(await claimUnreadReply(LEASE_CUTOFF)).toBeNull()
  })
})

describe('loadReplyConversation', () => {
  it('loads the finding with its PR and the latest ten live replies written before the one to read, oldest first', async () => {
    const finding = { title: 'Crashes on empty.', body: 'sumItems throws.', repoFullName: 'acme/shop', prNumber: 7 }
    results = [
      [finding],
      [
        { author: 'lead', body: 'Will you fix it?' },
        { author: 'dev', body: 'Looking.' },
      ],
    ]

    const conversation = await loadReplyConversation({ id: 61, findingId: 31, githubCreatedAt: REPLY.githubCreatedAt })

    const [findingQuery, repliesQuery] = callsOf('select')

    expect(conversation).toEqual({
      finding,
      earlier: [
        { author: 'dev', body: 'Looking.' },
        { author: 'lead', body: 'Will you fix it?' },
      ],
    })
    expect(params(findingQuery.steps.where)).toEqual([31])
    expect(params(repliesQuery.steps.where)).toEqual([31, REPLY.githubCreatedAt.toISOString()])
    expect(repliesQuery.steps.orderBy.map(render)).toEqual([
      '"pr_review_finding_replies"."github_created_at" desc',
      '"pr_review_finding_replies"."id" desc',
    ])
    expect(repliesQuery.steps.limit).toBe(10)
  })
})

describe('saveReplyDecision', () => {
  it('saves the decision only while the reply still has the text the model read', async () => {
    await saveReplyDecision({ id: 61, body: 'Done in 8c1f2ab.' }, 'fixed')

    const [update] = callsOf('update')

    expect(callsOf('update')).toHaveLength(1)
    expect(update.table).toBe(prReviewFindingReplies)
    expect(update.steps.set).toEqual({ decision: 'fixed', updatedAt: expect.any(Date) })
    expect(params(update.steps.where)).toEqual([61, 'Done in 8c1f2ab.'])
  })
})
