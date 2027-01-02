import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { sql } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_WAIT_BLOCK,
} from '../constants.js'

let queue = []
let calls = []

function aliased(chain, name) {
  return new Proxy(chain, {
    get: (target, key) => (typeof key !== 'string' || key in target ? target[key] : sql.raw(`"${name}"."${key}"`)),
  })
}

function makeChain(op, columns) {
  const call = { op, columns, steps: {} }
  calls.push(call)

  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    innerJoinLateral: () => {
      call.steps.joins = [...(call.steps.joins ?? []), 'inner lateral']
      return chain
    },
    leftJoinLateral: () => {
      call.steps.joins = [...(call.steps.joins ?? []), 'left lateral']
      return chain
    },
    where: condition => {
      call.steps.where = condition
      return chain
    },
    orderBy: () => chain,
    limit: count => {
      call.steps.limit = count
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
    onConflictDoNothing: () => chain,
    as: name => aliased(chain, name),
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
        transaction: work => work({ insert: () => makeChain('tx.insert') }),
      }
    },
  }
})

const {
  createFlowRun,
  createItemFlowRun,
  finishFlowRun,
  isFlowRunLive,
  listFlowRuns,
  listLastFlowRuns,
  waitFlowRun,
  claimAnsweredFlowRun,
  claimInterruptedFlowRun,
  releaseFlowRun,
  renewFlowRunLeases,
  listInterruptedFlowRuns,
  listLiveFlowRunIds,
  getFlowRun,
  stopFlowRun,
  stopLiveFlowTests,
  stopWaitingFlowRuns,
  markFlowRunContinued,
  clearFlowRunContinued,
  listAnsweredFlowRuns,
} = await import('./flow-runs.js')

const NOW = new Date('2026-12-21T09:00:00Z')
const LEASE_END = new Date('2026-12-21T09:02:00Z')

function render(sql) {
  return new PgDialect().sqlToQuery(sql)
}

beforeEach(() => {
  queue = []
  calls = []
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createItemFlowRun', () => {
  it('claims the item and inserts its run in one transaction, leased to this process for a while', async () => {
    const trigger = { id: '48213' }
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const row = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger }
    queue = [[{ id: 5 }], [row]]

    expect(await createItemFlowRun(3, 'ticket:48213', { trigger, graph })).toEqual(row)
    expect(calls.map(call => call.op)).toEqual(['tx.insert', 'tx.insert'])
    expect(calls[0].steps.values).toEqual({ flowId: 3, itemKey: 'ticket:48213' })
    expect(calls[1].steps.values).toEqual({
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger,
      graph,
      isTest: false,
      leasedUntil: LEASE_END,
    })
  })

  it('inserts no run when the item was already claimed', async () => {
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    queue = [[]]

    expect(await createItemFlowRun(3, 'ticket:48213', { trigger: { id: '48213' }, graph })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['tx.insert'])
    expect(calls[0].steps.values).toEqual({ flowId: 3, itemKey: 'ticket:48213' })
  })
})

describe('createFlowRun', () => {
  it('inserts the run of the flow, leased to this process for a while', async () => {
    const trigger = { id: '48213' }
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const row = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger }
    queue = [[row]]

    expect(await createFlowRun(3, { status: FLOW_RUN_RUNNING, trigger, graph })).toEqual(row)
    expect(calls.map(call => call.op)).toEqual(['insert'])
    expect(calls[0].steps.values).toEqual({
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger,
      graph,
      isTest: false,
      start: null,
      leasedUntil: LEASE_END,
    })
  })

  it('keeps the block a run that goes on starts at, so a restart goes on from there', async () => {
    const trigger = { id: '48213' }
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const start = { blockIds: ['b'], steps: [], outputs: { ticket: trigger } }
    queue = [[{ id: 12, flowId: 3, status: FLOW_RUN_RUNNING, trigger }]]

    await createFlowRun(3, { status: FLOW_RUN_RUNNING, trigger, graph, start })

    expect(calls.map(call => call.op)).toEqual(['insert'])
    expect(calls[0].steps.values).toEqual({
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger,
      graph,
      isTest: false,
      start,
      leasedUntil: LEASE_END,
    })
  })

  it('marks a test run', async () => {
    const trigger = { id: '48213' }
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    queue = [[{ id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger }]]

    await createFlowRun(3, { status: FLOW_RUN_RUNNING, trigger, graph, isTest: true })

    expect(calls.map(call => call.op)).toEqual(['insert'])
    expect(calls[0].steps.values).toEqual({
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger,
      graph,
      isTest: true,
      start: null,
      leasedUntil: LEASE_END,
    })
  })
})

describe('finishFlowRun', () => {
  it('stores how the run ended and when only while it is still going, so a stopped or ended run keeps how it ended', async () => {
    queue = [[{ id: 11 }], []]

    expect(await finishFlowRun(11, { status: FLOW_RUN_DONE, steps: [], error: null })).toBe(true)
    expect(await finishFlowRun(11, { status: FLOW_RUN_DONE, steps: [], error: null })).toBe(false)

    expect(calls.map(call => call.op)).toEqual(['update', 'update'])
    expect(calls[0].steps.set).toEqual({ status: FLOW_RUN_DONE, steps: [], error: null, finishedAt: expect.any(Date) })
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" = $1 and "flow_runs"."status" in ($2, $3))',
      params: [11, FLOW_RUN_RUNNING, FLOW_RUN_WAITING],
    })
  })

  it('keeps the steps already stored when the end brings none', async () => {
    await finishFlowRun(11, { status: FLOW_RUN_FAILED, error: 'Recursion limit reached' })

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({
      status: FLOW_RUN_FAILED,
      error: 'Recursion limit reached',
      finishedAt: expect.any(Date),
    })
  })
})

describe('listFlowRuns', () => {
  it('returns the runs of a flow the user owns, each with the blocks it waits on, tests left out', async () => {
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const row = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' } }
    const waiting = { ...row, id: 12, status: FLOW_RUN_WAITING }
    queue = [
      [
        { ...row, flowGraph: graph },
        { ...waiting, flowGraph: graph },
      ],
      [{ runId: 12, blockId: 'q' }],
    ]

    expect(await listFlowRuns(3, 7)).toEqual({
      graph,
      runs: [
        { ...row, waitingAt: [] },
        { ...waiting, waitingAt: ['q'] },
      ],
    })
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."flow_id" = $1 and "flows"."user_id" = $2 and "flow_runs"."is_test" = $3)',
      params: [3, 7, false],
    })
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(render(calls[1].steps.where)).toMatchObject({
      sql: '("flow_asks"."run_id" in ($1) and "flow_asks"."resumed_at" is null)',
      params: [12],
    })
  })

  it('gives a run no blocks to wait on when it does not wait', async () => {
    const graph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const row = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' } }
    queue = [[{ ...row, flowGraph: graph }]]

    expect(await listFlowRuns(3, 7)).toEqual({ graph, runs: [{ ...row, waitingAt: [] }] })
    expect(calls.map(call => call.op)).toEqual(['select'])
  })

  it('gives no graph when the flow has no runs', async () => {
    expect(await listFlowRuns(3, 7)).toEqual({ graph: null, runs: [] })
    expect(calls.map(call => call.op)).toEqual(['select'])
  })

  it('gives each run the graph it ran with only when the flow changed since, and whether it went on', async () => {
    const flowGraph = { blocks: [{ id: 'a', ref: 'ticket' }], lines: [] }
    const ranWith = { blocks: [{ id: 'a' }], lines: [] }
    const continuedAt = new Date('2026-12-30T10:00:00Z')
    queue = [
      [
        {
          id: 11,
          flowId: 3,
          status: FLOW_RUN_RUNNING,
          trigger: { id: '48213' },
          graph: ranWith,
          continuedAt,
          flowGraph,
        },
      ],
    ]

    const { graph, runs } = await listFlowRuns(3, 7)

    expect(graph).toEqual(flowGraph)
    expect(runs).toHaveLength(1)
    expect(runs[0]).toMatchObject({ graph: ranWith, continuedAt })
    expect(runs[0]).not.toHaveProperty('flowGraph')
    expect(calls).toHaveLength(1)
    expect(render(calls[0].columns.graph).sql).toBe('nullif("flow_runs"."graph", "flows"."graph")')
  })
})

describe('listLastFlowRuns', () => {
  it('names the block each last run got to, as the run saw it, and the open ask it waits on', async () => {
    const startedAt = new Date('2026-12-21T09:00:00Z')
    queue = [
      [
        {
          id: 11,
          flowId: 3,
          status: FLOW_RUN_WAITING,
          error: null,
          blockTitle: 'Legal review',
          startedAt,
          askId: 8,
          askKind: FLOW_APPROVAL_BLOCK,
        },
        {
          id: 12,
          flowId: 4,
          status: FLOW_RUN_RUNNING,
          error: null,
          blockTitle: null,
          startedAt,
          askId: null,
          askKind: null,
        },
      ],
    ]

    expect(await listLastFlowRuns(7)).toEqual([
      {
        id: 11,
        flowId: 3,
        status: FLOW_RUN_WAITING,
        error: null,
        blockTitle: 'Legal review',
        startedAt,
        askId: 8,
        askKind: FLOW_APPROVAL_BLOCK,
      },
      {
        id: 12,
        flowId: 4,
        status: FLOW_RUN_RUNNING,
        error: null,
        blockTitle: null,
        startedAt,
        askId: null,
        askKind: null,
      },
    ])
  })

  it('reads one run and one open ask for each flow of the user, so it does not go through every run', async () => {
    queue = [[]]

    await listLastFlowRuns(7)

    const [lastRun, openAsk, flowsOfUser] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'select', 'select'])
    expect(render(lastRun.steps.where)).toMatchObject({
      sql: '("flow_runs"."flow_id" = "flows"."id" and "flow_runs"."is_test" = $1)',
      params: [false],
    })
    expect(lastRun.steps.limit).toBe(1)
    expect(render(lastRun.columns.blockTitle.sql)).toMatchObject({
      sql: `(select block ->> 'title' from jsonb_array_elements(coalesce("flow_runs"."graph", "flows"."graph") -> 'blocks') as block where block ->> 'id' = case when "flow_runs"."status" = $1 then (select step ->> 'blockId' from jsonb_array_elements("flow_runs"."steps") with ordinality as ran(step, n) where step ->> 'stopped' = 'true' or step ->> 'error' is not null order by n desc limit 1) else coalesce((select step ->> 'blockId' from jsonb_array_elements("flow_runs"."steps") with ordinality as ran(step, n) where step ->> 'stopped' = 'true' or step ->> 'error' is not null order by n desc limit 1), "flow_runs"."steps" -> -1 ->> 'blockId') end)`,
      params: [FLOW_RUN_FAILED],
    })
    expect(Object.keys(lastRun.columns)).not.toContain('steps')
    expect(render(openAsk.steps.where)).toMatchObject({
      sql: '("flow_asks"."run_id" = "last_run"."id" and "flow_asks"."user_id" = $1 and "flow_asks"."kind" <> $2 and "flow_asks"."answered_at" is null)',
      params: [7, FLOW_WAIT_BLOCK],
    })
    expect(openAsk.steps.limit).toBe(1)
    expect(flowsOfUser.steps.joins).toEqual(['inner lateral', 'left lateral'])
    expect(render(flowsOfUser.steps.where)).toMatchObject({ sql: '"flows"."user_id" = $1', params: [7] })
  })
})

describe('isFlowRunLive', () => {
  it('says whether the run is still running or waiting', async () => {
    queue = [[{ id: 11 }], []]

    expect(await isFlowRunLive(11)).toBe(true)
    expect(await isFlowRunLive(11)).toBe(false)
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" = $1 and "flow_runs"."status" in ($2, $3))',
      params: [11, FLOW_RUN_RUNNING, FLOW_RUN_WAITING],
    })
  })
})

describe('waitFlowRun', () => {
  it('marks the run as waiting and keeps the steps so far, unless someone stopped it meanwhile', async () => {
    queue = [[{ id: 11 }], []]

    expect(await waitFlowRun(11, { steps: [{ blockId: 'a' }] })).toBe(true)
    expect(await waitFlowRun(11, { steps: [{ blockId: 'a' }] })).toBe(false)
    expect(calls.map(call => call.op)).toEqual(['update', 'update'])
    expect(calls[0].steps.set).toEqual({ status: FLOW_RUN_WAITING, steps: [{ blockId: 'a' }] })
    expect(render(calls[0].steps.where).params).toEqual([11, FLOW_RUN_STOPPED])
  })
})

describe('releaseFlowRun', () => {
  it('puts a claimed run back to waiting while nothing else moved it', async () => {
    queue = [[]]

    await releaseFlowRun(11)

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ status: FLOW_RUN_WAITING })
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" = $1 and "flow_runs"."status" = $2)',
      params: [11, FLOW_RUN_RUNNING],
    })
  })
})

describe('claimAnsweredFlowRun', () => {
  it('takes a waiting run with an answer to go on with, leased to this process for a while', async () => {
    const row = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' } }
    queue = [[row]]

    expect(await claimAnsweredFlowRun(11)).toEqual(row)
    expect(calls.map(call => call.op)).toEqual(['update', 'select'])
    expect(calls[0].steps.set).toEqual({ status: FLOW_RUN_RUNNING, leasedUntil: LEASE_END })
  })

  it('returns null when another process took it or nobody answered', async () => {
    queue = [[]]

    expect(await claimAnsweredFlowRun(11)).toBeNull()

    const [claim, answered] = calls

    expect(calls.map(call => call.op)).toEqual(['update', 'select'])
    expect(render(claim.steps.where).sql).toBe('("flow_runs"."id" = $1 and "flow_runs"."status" = $2 and exists $3)')
    expect(render(claim.steps.where).params.slice(0, 2)).toEqual([11, FLOW_RUN_WAITING])
    expect(render(answered.steps.where)).toEqual({
      sql: '("flow_asks"."run_id" = $1 and "flow_asks"."answered_at" is not null and "flow_asks"."resumed_at" is null)',
      params: [11],
      typings: expect.any(Array),
    })
  })
})

describe('listAnsweredFlowRuns', () => {
  it('returns the waiting runs with an answer nobody went on with, with their flows and the graph they run', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_AGENT_BLOCK }], lines: [] }

    queue = [
      [
        { id: 11, flowId: 3, isTest: false, graph },
        { id: 14, flowId: 4, isTest: true, graph },
      ],
    ]

    expect(await listAnsweredFlowRuns()).toEqual([
      { id: 11, flowId: 3, isTest: false, graph },
      { id: 14, flowId: 4, isTest: true, graph },
    ])

    const [runs, answered] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(Object.keys(runs.columns)).toEqual(['id', 'flowId', 'isTest', 'graph'])
    expect(render(runs.steps.where).sql).toBe('("flow_runs"."status" = $1 and exists $2)')
    expect(render(runs.steps.where).params[0]).toBe(FLOW_RUN_WAITING)
    expect(render(answered.steps.where).sql).toBe(
      '("flow_asks"."run_id" = "flow_runs"."id" and "flow_asks"."answered_at" is not null and "flow_asks"."resumed_at" is null)'
    )
  })
})

describe('markFlowRunContinued', () => {
  it('marks a failed run of the user as gone on from, once', async () => {
    queue = [[{ id: 11 }], []]

    expect(await markFlowRunContinued(11, { flowId: 3, userId: 7 })).toBe(true)
    expect(await markFlowRunContinued(11, { flowId: 3, userId: 7 })).toBe(false)

    const [owned, mark] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'update', 'select', 'update'])
    expect(mark.steps.set).toEqual({ continuedAt: expect.any(Date) })
    expect(render(mark.steps.where).sql).toBe(
      '("flow_runs"."id" = $1 and "flow_runs"."flow_id" = $2 and "flow_runs"."status" = $3 and "flow_runs"."continued_at" is null and exists $4)'
    )
    expect(render(mark.steps.where).params.slice(0, 3)).toEqual([11, 3, FLOW_RUN_FAILED])
    expect(render(owned.steps.where)).toMatchObject({
      sql: '("flows"."id" = "flow_runs"."flow_id" and "flows"."user_id" = $1)',
      params: [7],
    })
  })
})

describe('listInterruptedFlowRuns', () => {
  it('returns the runs still marked as running that no process renewed the lease of, with the graph and block they started with', async () => {
    const row = {
      id: 11,
      flowId: 3,
      status: FLOW_RUN_RUNNING,
      trigger: { id: '48213' },
      graph: { blocks: [], lines: [] },
      start: null,
    }

    queue = [[row]]

    expect(await listInterruptedFlowRuns()).toEqual([row])
    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(render(calls[0].columns.graph).sql).toBe('coalesce("flow_runs"."graph", "flows"."graph")')
    expect(render(sql`${calls[0].columns.start}`).sql).toBe('"flow_runs"."start"')
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."status" = $1 and ("flow_runs"."leased_until" is null or "flow_runs"."leased_until" < $2))',
      params: [FLOW_RUN_RUNNING, NOW.toISOString()],
    })
  })
})

describe('claimInterruptedFlowRun', () => {
  it('takes the lease of a run still marked as running once its lease ran out, so only one process goes on with it', async () => {
    queue = [[{ id: 11 }], []]

    expect(await claimInterruptedFlowRun(11)).toBe(true)
    expect(await claimInterruptedFlowRun(11)).toBe(false)
    expect(calls.map(call => call.op)).toEqual(['update', 'update'])
    expect(calls[0].steps.set).toEqual({ leasedUntil: LEASE_END })
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" = $1 and "flow_runs"."status" = $2 and ("flow_runs"."leased_until" is null or "flow_runs"."leased_until" < $3))',
      params: [11, FLOW_RUN_RUNNING, NOW.toISOString()],
    })
  })
})

describe('renewFlowRunLeases', () => {
  it('keeps the runs this process is running leased to it, and reaches for nothing when it runs none', async () => {
    await renewFlowRunLeases([11, 12])
    await renewFlowRunLeases([])

    expect(calls.map(call => call.op)).toEqual(['update'])
    expect(calls[0].steps.set).toEqual({ leasedUntil: LEASE_END })
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" in ($1, $2) and "flow_runs"."status" = $3)',
      params: [11, 12, FLOW_RUN_RUNNING],
    })
  })
})

describe('listLiveFlowRunIds', () => {
  it('returns the ids of the runs of the flow still running or waiting for an answer', async () => {
    queue = [[{ id: 11 }, { id: 12 }]]

    expect(await listLiveFlowRunIds(3, 1)).toEqual([11, 12])
    expect(calls.map(call => call.op)).toEqual(['select'])
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."flow_id" = $1 and "flows"."user_id" = $2 and "flow_runs"."status" in ($3, $4))',
      params: [3, 1, FLOW_RUN_RUNNING, FLOW_RUN_WAITING],
    })
  })
})

describe('getFlowRun', () => {
  it('returns the run of a flow the user owns with the graph it ran, or null when there is none', async () => {
    const testRun = { id: 11, flowId: 3, status: FLOW_RUN_RUNNING, trigger: { id: '48213' }, isTest: true }
    queue = [[testRun], []]

    expect(await getFlowRun(11, { flowId: 3, userId: 1, isTest: true })).toEqual(testRun)
    expect(render(calls[0].steps.where)).toMatchObject({
      sql: '("flow_runs"."id" = $1 and "flow_runs"."flow_id" = $2 and "flows"."user_id" = $3 and "flow_runs"."is_test" = $4)',
      params: [11, 3, 1, true],
    })
    expect(render(sql`${calls[0].columns.graph}`).sql).toBe('"flow_runs"."graph"')
    expect(await getFlowRun(12, { flowId: 3, userId: 1, isTest: true })).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['select', 'select'])
    expect(render(calls[1].steps.where).params).toEqual([12, 3, 1, true])
  })
})

describe('stopLiveFlowTests', () => {
  it('stops the tests of the flow still running or waiting for an answer and returns their ids', async () => {
    queue = [[{ id: 11 }]]

    expect(await stopLiveFlowTests(3, 1)).toEqual([11])

    const [owned, stop] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'update'])
    expect(stop.steps.set).toEqual({
      status: FLOW_RUN_STOPPED,
      error: 'You stopped the test.',
      finishedAt: expect.any(Date),
    })
    expect(render(stop.steps.where).sql).toBe(
      '("flow_runs"."flow_id" = $1 and "flow_runs"."is_test" = $2 and "flow_runs"."status" in ($3, $4) and exists $5)'
    )
    expect(render(stop.steps.where).params.slice(0, 4)).toEqual([3, true, FLOW_RUN_RUNNING, FLOW_RUN_WAITING])
    expect(render(owned.steps.where)).toMatchObject({ params: [1] })
  })
})

describe('stopWaitingFlowRuns', () => {
  it('stops the runs of the flow waiting for an answer, tests left out, and returns their ids', async () => {
    queue = [[{ id: 11 }, { id: 12 }]]

    expect(await stopWaitingFlowRuns(3, 1)).toEqual([11, 12])

    const [owned, stop] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'update'])
    expect(stop.steps.set).toEqual({
      status: FLOW_RUN_STOPPED,
      error: 'You turned the flow off while the run waited.',
      finishedAt: NOW,
    })
    expect(render(stop.steps.where).sql).toBe(
      '("flow_runs"."flow_id" = $1 and "flow_runs"."is_test" = $2 and "flow_runs"."status" = $3 and exists $4)'
    )
    expect(render(stop.steps.where).params.slice(0, 3)).toEqual([3, false, FLOW_RUN_WAITING])
    expect(render(owned.steps.where)).toMatchObject({ params: [1] })
  })
})

describe('stopFlowRun', () => {
  it('stops a run of the user still running or waiting, and returns it, or null when there is none to stop', async () => {
    const stopped = { id: 11, flowId: 3, status: FLOW_RUN_STOPPED, trigger: { id: '48213' }, isTest: false }
    queue = [[stopped], []]

    expect(await stopFlowRun(11, { flowId: 3, userId: 1 })).toEqual(stopped)
    expect(await stopFlowRun(11, { flowId: 3, userId: 1 })).toBeNull()

    const [owned, stop] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'update', 'select', 'update'])
    expect(stop.steps.set).toEqual({ status: FLOW_RUN_STOPPED, error: 'You stopped the run.', finishedAt: NOW })
    expect(render(stop.steps.where).sql).toBe(
      '("flow_runs"."id" = $1 and "flow_runs"."flow_id" = $2 and "flow_runs"."is_test" = $3 and "flow_runs"."status" in ($4, $5) and exists $6)'
    )
    expect(render(stop.steps.where).params.slice(0, 5)).toEqual([11, 3, false, FLOW_RUN_RUNNING, FLOW_RUN_WAITING])
    expect(render(owned.steps.where)).toMatchObject({
      sql: '("flows"."id" = "flow_runs"."flow_id" and "flows"."user_id" = $1)',
      params: [1],
    })
  })
})

describe('clearFlowRunContinued', () => {
  it('lets a run of the user go on again when the newer run could not start', async () => {
    await clearFlowRunContinued(11, 7)

    const [owned, clear] = calls

    expect(calls.map(call => call.op)).toEqual(['select', 'update'])
    expect(clear.steps.set).toEqual({ continuedAt: null })
    expect(render(clear.steps.where).sql).toBe('("flow_runs"."id" = $1 and exists $2)')
    expect(render(clear.steps.where).params[0]).toBe(11)
    expect(render(owned.steps.where)).toMatchObject({
      sql: '("flows"."id" = "flow_runs"."flow_id" and "flows"."user_id" = $1)',
      params: [7],
    })
  })
})
