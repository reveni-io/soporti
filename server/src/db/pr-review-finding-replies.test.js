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
    limit: record('limit'),
    values: record('values'),
    onConflictDoUpdate: record('onConflictDoUpdate'),
    then: (resolve, reject) => Promise.resolve(results.shift() ?? []).then(resolve, reject),
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  insert: table => makeChain('insert', table),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const { saveFindingReply } = await import('./pr-review-finding-replies.js')
const { prReviewFindingReplies } = await import('./schema.js')

const DIALECT = new PgDialect()
const REPLY = {
  githubCommentId: '4224005530',
  author: 'dev',
  body: 'Fixed in the next commit.',
  url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
  githubCreatedAt: new Date('2027-01-01T09:30:00Z'),
  githubUpdatedAt: new Date('2027-01-01T09:30:00Z'),
  deletedAt: null,
}

function render(fragment) {
  return DIALECT.sqlToQuery(fragment).sql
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

    await saveFindingReply('4224005529', REPLY)

    const [lookup] = callsOf('select')
    const [inserted] = callsOf('insert')

    expect(DIALECT.sqlToQuery(lookup.steps.where).params).toEqual(['4224005529'])
    expect(lookup.steps.limit).toBe(1)
    expect(inserted.table).toBe(prReviewFindingReplies)
    expect(inserted.steps.values).toEqual([{ ...REPLY, findingId: 31 }])
    expect(inserted.steps.onConflictDoUpdate.target).toBe(prReviewFindingReplies.githubCommentId)
  })

  it('saves nothing when the comment it answers is not one of Soporti findings', async () => {
    results = [[]]

    await saveFindingReply('4224009999', REPLY)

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
})
