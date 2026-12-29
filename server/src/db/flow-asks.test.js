import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function makeChain(op, columns) {
  const call = { op, columns, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: condition => {
      call.steps.where = condition
      return chain
    },
    orderBy: () => chain,
    limit: () => chain,
    onConflictDoNothing: () => chain,
    set: v => {
      call.steps.set = v
      return chain
    },
    values: v => {
      call.steps.values = v
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => Promise.resolve(queue.shift() ?? []).then(resolve, reject),
  }
  return chain
}

vi.mock('./index.js', () => ({
  getDb: () => ({
    select: columns => makeChain('select', columns),
    insert: () => makeChain('insert'),
    update: () => makeChain('update'),
  }),
}))

const {
  createFlowAsks,
  listOpenFlowAsks,
  findOpenFlowAsk,
  getFlowAsk,
  answerFlowAsk,
  answerLateFlowAsks,
  findAnswerRefusal,
  closeFlowAsks,
  takeFlowAnswers,
} = await import('./flow-asks.js')

const ASK = { id: 21, runId: 11, userId: 9, kind: 'approval', title: 'You say yes', text: 'Send it?' }

beforeEach(() => {
  queue = []
  calls = []
})

describe('createFlowAsks', () => {
  it('stores the asks and returns only the new ones', async () => {
    queue = [[ASK]]

    expect(await createFlowAsks([{ runId: 11, interruptId: 'i1' }])).toEqual([ASK])
    expect(calls[0].steps.values).toEqual([{ runId: 11, interruptId: 'i1' }])
  })
})

describe('listOpenFlowAsks', () => {
  it('returns the open asks of the user with the name of their flow', async () => {
    queue = [[{ ...ASK, flowName: 'Urgent tickets' }]]

    expect(await listOpenFlowAsks(9)).toEqual([{ ...ASK, flowName: 'Urgent tickets' }])
  })
})

describe('findOpenFlowAsk', () => {
  it('returns the unanswered ask of the run, or null when there is none', async () => {
    queue = [[ASK], []]

    expect(await findOpenFlowAsk(11)).toEqual(ASK)
    expect(await findOpenFlowAsk(12)).toBeNull()
  })
})

describe('getFlowAsk', () => {
  it('returns the ask, or null when it is not for this user', async () => {
    queue = [[ASK], []]

    expect(await getFlowAsk(21, 9)).toEqual(ASK)
    expect(await getFlowAsk(21, 8)).toBeNull()
  })

  it('reads the graph the run started with, or the flow graph for a run stored without one', async () => {
    queue = [[ASK]]

    await getFlowAsk(21, 9)

    expect(new PgDialect().sqlToQuery(calls[0].columns.graph).sql).toBe(
      'coalesce("flow_runs"."graph", "flows"."graph")'
    )
  })
})

describe('answerFlowAsk', () => {
  it('stores the answer once', async () => {
    queue = [[{ ...ASK, answer: { port: 'yes' } }], []]

    expect(await answerFlowAsk(21, 9, { port: 'yes' })).toEqual({ ...ASK, answer: { port: 'yes' } })
    expect(calls[0].steps.set).toEqual({ answer: { port: 'yes' }, answeredAt: expect.any(Date) })
    expect(await answerFlowAsk(21, 9, { port: 'no' })).toBeNull()
  })

  it('takes the answer only while the question has no deadline or it has not passed', async () => {
    queue = [[]]

    expect(await answerFlowAsk(21, 9, { port: 'yes' })).toBeNull()

    const { sql, params } = new PgDialect().sqlToQuery(calls[0].steps.where)
    expect(sql).toContain('("flow_asks"."expires_at" is null or "flow_asks"."expires_at" > $3)')
    expect(params[2]).toBe(calls[0].steps.set.answeredAt.toISOString())
  })
})

describe('findAnswerRefusal', () => {
  const past = new Date(Date.now() - 60_000)

  it('says the time ran out only once the deadline has passed', () => {
    expect(findAnswerRefusal({ expiresAt: null })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: new Date(Date.now() + 60_000) })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: past })).toBe('Its time ran out, so your answer no longer counts.')
  })

  it('leaves a question answered before its deadline to the caller, and says when the deadline answered it', () => {
    const answeredBefore = new Date(past.getTime() - 60_000)
    const answeredAfter = new Date(past.getTime() + 1000)

    expect(findAnswerRefusal({ expiresAt: past, answeredAt: answeredBefore })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: past, answeredAt: answeredAfter })).toBe(
      'Its time ran out, so your answer no longer counts.'
    )
  })

  it('says the run ended before anyone answered', () => {
    expect(findAnswerRefusal({ expiresAt: null, answeredAt: past, answer: { closed: true } })).toBe(
      'The run ended before anyone answered, so your answer no longer counts.'
    )
  })
})

describe('closeFlowAsks', () => {
  it('closes the questions of the run nobody answered, so none of them takes an answer or waits', async () => {
    await closeFlowAsks(11)

    expect(calls).toHaveLength(1)
    expect(calls[0].op).toBe('update')
    expect(calls[0].steps.set).toEqual({
      answer: { closed: true },
      answeredAt: expect.any(Date),
      resumedAt: calls[0].steps.set.answeredAt,
    })
    const { sql, params } = new PgDialect().sqlToQuery(calls[0].steps.where)
    expect(sql).toContain('"answered_at" is null')
    expect(params).toEqual([11])
  })
})

describe('answerLateFlowAsks', () => {
  it('answers the asks past their time and returns each run once', async () => {
    const now = new Date('2026-12-21T09:00:00Z')
    queue = [[{ runId: 11 }, { runId: 11 }, { runId: 12 }]]

    expect(await answerLateFlowAsks(now)).toEqual([11, 12])
    expect(calls[0].steps.set).toEqual({ answer: { late: true }, answeredAt: now })
  })
})

describe('takeFlowAnswers', () => {
  it('marks the answers of a run as used and returns them by interrupt, with how long each waited', async () => {
    const createdAt = new Date('2026-12-24T09:00:00Z')
    const answeredAt = new Date('2026-12-24T11:30:00Z')
    queue = [[{ interruptId: 'i1', answer: { port: 'yes' }, createdAt, answeredAt }]]

    expect(await takeFlowAnswers(11)).toEqual({ i1: { port: 'yes', waited: 9_000_000 } })
    expect(calls[0].steps.set).toEqual({ resumedAt: expect.any(Date) })
  })
})
