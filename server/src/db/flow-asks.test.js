import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { sql } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import {
  FLOW_APPROVAL_BLOCK,
  FLOW_NO_PORT,
  FLOW_RUN_WAITING,
  FLOW_WAIT_BLOCK,
  FLOW_YES_PORT,
  MS_PER_SECOND,
} from '../constants.js'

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
    orderBy: (...order) => {
      call.steps.orderBy = order
      return chain
    },
    limit: () => chain,
    onConflictDoNothing: () => {
      call.steps.onConflict = 'nothing'
      return chain
    },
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

vi.mock('./index.js', () => {
  return {
    getDb: () => {
      return {
        select: columns => makeChain('select', columns),
        insert: () => makeChain('insert'),
        update: () => makeChain('update'),
      }
    },
  }
})

const {
  createFlowAsks,
  listOpenFlowAsks,
  findOpenFlowAsk,
  getFlowAsk,
  answerFlowAsk,
  answerLateFlowAsks,
  findAnswerRefusal,
  closeFlowAsks,
  readFlowAnswers,
  markFlowAnswersUsed,
  listUntoldFlowAsks,
  markFlowAskTold,
} = await import('./flow-asks.js')
const { flowAsks } = await import('./schema.js')

const TIME_RAN_OUT = 'Its time ran out, so your answer no longer counts.'
const RUN_ENDED = 'The run ended before anyone answered, so your answer no longer counts.'

const ASK_TITLE = 'You say yes'
const ASK_TEXT = 'Send it?'

const ONE_MINUTE_MS = 60_000
const NOW = '2026-12-21T09:00:00Z'

const ANSWERABLE_WHERE_RE =
  /^\("flow_asks"\."id" = \$1 and "flow_asks"\."user_id" = \$2 and "flow_asks"\."answered_at" is null and /

beforeEach(() => {
  queue = []
  calls = []
})

describe('createFlowAsks', () => {
  it('stores the asks and skips the ones a rerun already stored', async () => {
    await createFlowAsks([{ runId: 11, interruptId: 'i1' }])

    expect(calls.map(call => call.op)).toEqual(['insert'])
    expect(calls[0].steps.values).toEqual([{ runId: 11, interruptId: 'i1' }])
    expect(calls[0].steps.onConflict).toBe('nothing')
  })
})

describe('listUntoldFlowAsks', () => {
  it('returns the open asks of a run nobody was told about yet, never a wait', async () => {
    const ask = { id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }

    queue = [[ask]]

    expect(await listUntoldFlowAsks(11)).toEqual([ask])

    const { sql, params } = new PgDialect().sqlToQuery(calls[0].steps.where)

    expect(sql).toContain('"flow_asks"."answered_at" is null')
    expect(sql).toContain('"flow_asks"."notified_at" is null')
    expect(sql).toContain('"flow_asks"."kind" <> $2')
    expect(params).toEqual([11, FLOW_WAIT_BLOCK])
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('markFlowAskTold', () => {
  it('records when whoever answers was told', async () => {
    await markFlowAskTold(21)

    expect(calls[0].steps.set).toEqual({ notifiedAt: expect.any(Date) })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where).params).toEqual([21])
    expect(calls.map(call => call.op)).toEqual(['update'])
  })
})

describe('listOpenFlowAsks', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the open asks of the user that can still be answered, with the name of their flow', async () => {
    const now = new Date(NOW)

    vi.useFakeTimers({ now, toFake: ['Date'] })
    queue = [
      [
        {
          id: 21,
          runId: 11,
          userId: 9,
          kind: FLOW_APPROVAL_BLOCK,
          title: ASK_TITLE,
          text: ASK_TEXT,
          flowName: 'Urgent tickets',
        },
      ],
    ]

    expect(await listOpenFlowAsks(9)).toEqual([
      {
        id: 21,
        runId: 11,
        userId: 9,
        kind: FLOW_APPROVAL_BLOCK,
        title: ASK_TITLE,
        text: ASK_TEXT,
        flowName: 'Urgent tickets',
      },
    ])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."user_id" = $1 and "flow_asks"."kind" <> $2 and "flow_asks"."answered_at" is null and ("flow_asks"."expires_at" is null or "flow_asks"."expires_at" > $3) and "flow_runs"."status" = $4 and "flow_runs"."is_test" = $5)',
      params: [9, FLOW_WAIT_BLOCK, now.toISOString(), FLOW_RUN_WAITING, false],
    })
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('findOpenFlowAsk', () => {
  it('asks the database for the unanswered asks of a run oldest first, so the test bar always shows the same one', async () => {
    queue = [[{ id: 21, runId: 11 }]]

    await findOpenFlowAsk(11, 7)

    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(new PgDialect().sqlToQuery(sql`order by ${sql.join(calls[0].steps.orderBy, sql`, `)}`).sql).toBe(
      'order by "flow_asks"."id"'
    )
  })

  it('returns the unanswered ask of a run of a flow the user owns, or null when there is none', async () => {
    const ask = { id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }

    queue = [[ask], []]

    expect(await findOpenFlowAsk(11, 7)).toEqual(ask)
    expect(await findOpenFlowAsk(12, 7)).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."run_id" = $1 and "flows"."user_id" = $2 and "flow_asks"."answered_at" is null)',
      params: [11, 7],
    })
    expect(new PgDialect().sqlToQuery(calls[1].steps.where).params).toEqual([12, 7])
  })
})

describe('getFlowAsk', () => {
  it('returns the ask, or null when it is not for this user', async () => {
    const ask = { id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }

    queue = [[ask], []]

    expect(await getFlowAsk(21, 9)).toEqual(ask)
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."id" = $1 and "flow_asks"."user_id" = $2 and "flow_asks"."kind" <> $3)',
      params: [21, 9, FLOW_WAIT_BLOCK],
    })
    expect(await getFlowAsk(21, 8)).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(new PgDialect().sqlToQuery(calls[1].steps.where).params).toEqual([21, 8, FLOW_WAIT_BLOCK])
  })

  it('reads the graph the run started with, or the flow graph for a run stored without one', async () => {
    queue = [[{ id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }]]

    await getFlowAsk(21, 9)

    expect(new PgDialect().sqlToQuery(calls[0].columns.graph).sql).toBe(
      'coalesce("flow_runs"."graph", "flows"."graph")'
    )
    expect(calls.map(call => call.op)).toEqual(['select'])
  })

  it('reads the guard verdict kept with the ask, not the steps of the whole run', async () => {
    queue = [[{ id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }]]

    await getFlowAsk(21, 9)

    expect(calls[0].columns.guard).toBe(flowAsks.guard)
    expect(calls[0].columns.steps).toBeUndefined()
    expect(calls.map(call => call.op)).toEqual(['select'])
  })

  it('says whether the ask is of a test, so its run goes on in the test places of its flow', async () => {
    queue = [[{ id: 21, runId: 11, userId: 9, kind: FLOW_APPROVAL_BLOCK, title: ASK_TITLE, text: ASK_TEXT }]]

    await getFlowAsk(21, 9)

    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(new PgDialect().sqlToQuery(sql`${calls[0].columns.isTest}`).sql).toBe('"flow_runs"."is_test"')
  })
})

describe('answerFlowAsk', () => {
  it('stores the answer once, only on an ask of that user that has no answer yet', async () => {
    queue = [
      [
        {
          id: 21,
          runId: 11,
          userId: 9,
          kind: FLOW_APPROVAL_BLOCK,
          title: ASK_TITLE,
          text: ASK_TEXT,
          answer: { port: FLOW_YES_PORT },
        },
      ],
      [],
    ]

    expect(await answerFlowAsk(21, 9, { port: FLOW_YES_PORT })).toEqual({
      id: 21,
      runId: 11,
      userId: 9,
      kind: FLOW_APPROVAL_BLOCK,
      title: ASK_TITLE,
      text: ASK_TEXT,
      answer: { port: FLOW_YES_PORT },
    })
    expect(calls[0].steps.set).toEqual({ answer: { port: FLOW_YES_PORT }, answeredAt: expect.any(Date) })
    expect(await answerFlowAsk(21, 9, { port: FLOW_NO_PORT })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['update', 'update'])

    const { sql, params } = new PgDialect().sqlToQuery(calls[1].steps.where)

    expect(sql).toMatch(ANSWERABLE_WHERE_RE)
    expect(params.slice(0, 2)).toEqual([21, 9])
  })

  it('takes the answer only while the question has no deadline or it has not passed', async () => {
    queue = [[]]

    expect(await answerFlowAsk(21, 9, { port: FLOW_YES_PORT })).toBeNull()

    const { sql, params } = new PgDialect().sqlToQuery(calls[0].steps.where)

    expect(sql).toContain('("flow_asks"."expires_at" is null or "flow_asks"."expires_at" > $3)')
    expect(params[2]).toBe(calls[0].steps.set.answeredAt.toISOString())
    expect(calls.map(call => call.op)).toEqual(['update'])
  })
})

describe('findAnswerRefusal', () => {
  it('says the time ran out only once the deadline has passed', () => {
    const past = new Date(Date.now() - ONE_MINUTE_MS)

    expect(findAnswerRefusal({ expiresAt: null })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: new Date(Date.now() + ONE_MINUTE_MS) })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: past })).toBe(TIME_RAN_OUT)
  })

  it('leaves a question answered before its deadline to the caller, and says when the deadline answered it', () => {
    const past = new Date(Date.now() - ONE_MINUTE_MS)

    const answeredBefore = new Date(past.getTime() - ONE_MINUTE_MS)
    const answeredAfter = new Date(past.getTime() + MS_PER_SECOND)

    expect(findAnswerRefusal({ expiresAt: past, answeredAt: answeredBefore })).toBeNull()
    expect(findAnswerRefusal({ expiresAt: past, answeredAt: answeredAfter })).toBe(TIME_RAN_OUT)
  })

  it('says the run ended before anyone answered', () => {
    const past = new Date(Date.now() - ONE_MINUTE_MS)

    expect(findAnswerRefusal({ expiresAt: null, answeredAt: past, answer: { closed: true } })).toBe(RUN_ENDED)
  })
})

describe('closeFlowAsks', () => {
  it('closes the questions of the run nobody answered, so none of them takes an answer or waits', async () => {
    await closeFlowAsks(11)

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({
      answer: { closed: true },
      answeredAt: expect.any(Date),
      resumedAt: calls[0].steps.set.answeredAt,
    })

    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."run_id" = $1 and "flow_asks"."answered_at" is null)',
      params: [11],
    })
  })
})

describe('answerLateFlowAsks', () => {
  it('answers the open asks past their time as late, at the time they ran out rather than when it was noticed', async () => {
    const now = new Date(NOW)

    await answerLateFlowAsks(now)

    const { answer, answeredAt } = calls[0].steps.set

    expect(Object.keys(calls[0].steps.set)).toEqual(['answer', 'answeredAt'])
    expect(answer).toEqual({ late: true })
    expect(new PgDialect().sqlToQuery(answeredAt).sql).toBe('"flow_asks"."expires_at"')
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."expires_at" < $1 and "flow_asks"."answered_at" is null)',
      params: [now.toISOString()],
    })
    expect(calls.map(call => call.op)).toEqual(['update'])
  })
})

describe('readFlowAnswers', () => {
  it('returns the answers of a run by interrupt, with how long each waited, and leaves them unused', async () => {
    const createdAt = new Date('2026-12-24T09:00:00Z')
    const answeredAt = new Date('2026-12-24T11:30:00Z')

    queue = [[{ interruptId: 'i1', answer: { port: FLOW_YES_PORT }, createdAt, answeredAt }]]

    expect(await readFlowAnswers(11)).toEqual({ i1: { port: FLOW_YES_PORT, waited: 150 * ONE_MINUTE_MS } })
    expect(new PgDialect().sqlToQuery(calls[0].steps.where)).toMatchObject({
      sql: '("flow_asks"."run_id" = $1 and "flow_asks"."answered_at" is not null and "flow_asks"."resumed_at" is null)',
      params: [11],
    })
    expect(calls.filter(call => call.steps.set)).toEqual([])
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('markFlowAnswersUsed', () => {
  it('marks only the answers the run took', async () => {
    await markFlowAnswersUsed(11, ['i1', 'i2'])

    const { sql, params } = new PgDialect().sqlToQuery(calls[0].steps.where)

    expect(calls[0].steps.set).toEqual({ resumedAt: expect.any(Date) })
    expect(sql).toContain('"flow_asks"."interrupt_id" in ($2, $3)')
    expect(params).toEqual([11, 'i1', 'i2'])
    expect(calls.map(call => call.op)).toEqual(['update'])
  })
})
