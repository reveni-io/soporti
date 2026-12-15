import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('drizzle-orm', async importOriginal => ({
  ...(await importOriginal()),
  and: (...preds) => ({ op: 'and', preds }),
  or: (...preds) => ({ op: 'or', preds }),
  eq: (col, val) => ({ op: 'eq', col, val }),
  lte: (col, val) => ({ op: 'lte', col, val }),
  isNull: col => ({ op: 'isNull', col }),
}))

let queue = []
let calls = []

function makeChain(op, arg) {
  const call = { op, arg, steps: {} }
  calls.push(call)
  const chain = {
    from: () => chain,
    innerJoin: (table, on) => {
      call.steps.innerJoin = { table, on }
      return chain
    },
    where: value => {
      call.steps.where = value
      return chain
    },
    orderBy: () => chain,
    limit: value => {
      call.steps.limit = value
      return chain
    },
    for: (strength, config) => {
      call.steps.for = { strength, config }
      return chain
    },
    set: value => {
      call.steps.set = value
      return chain
    },
    values: value => {
      call.steps.values = value
      return chain
    },
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])
      return promise.then(resolve, reject)
    },
  }
  return chain
}

const db = {
  select: arg => makeChain('select', arg),
  insert: () => makeChain('insert'),
  update: () => makeChain('update'),
  delete: () => makeChain('delete'),
  transaction: callback => callback(db),
}

vi.mock('./index.js', () => ({ getDb: () => db }))

const { PgDialect } = await import('drizzle-orm/pg-core')
const { scheduleShares, schedules, users } = await import('./schema.js')

const {
  listSchedules,
  getSchedule,
  countSchedules,
  createSchedule,
  updateSchedule,
  setSchedulePaused,
  listScheduleShares,
  setScheduleShares,
  deleteSchedule,
  claimDueSchedules,
  markScheduleRun,
  markManualScheduleRun,
  markInputChecked,
} = await import('./schedules.js')

const SCHEDULE_INPUT = {
  question: 'Failed payments in the last 24h',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  minute: 0,
  hour: 9,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
  nextRunAt: new Date('2026-07-28T07:00:00Z'),
}

beforeEach(() => {
  queue = []
  calls = []
})

const OWN_SCHEDULES_ONLY = { op: 'isNull', col: schedules.botId }
const SHARED_WITH_USER = {
  sql: 'exists (select 1 from "schedule_shares" where "schedule_shares"."schedule_id" = "schedules"."id" and "schedule_shares"."user_id" = $1)',
  params: [7],
}
const OWNED_SCHEDULE = {
  op: 'and',
  preds: [{ op: 'eq', col: schedules.id, val: 1 }, { op: 'eq', col: schedules.userId, val: 7 }, OWN_SCHEDULES_ONLY],
}
const PUBLIC_SCHEDULE = { id: 1, question: 'Failed payments', sharedCount: 0, isOwner: true, ownerName: 'Ana' }

function render(fragment) {
  const { sql, params } = new PgDialect().sqlToQuery(fragment)
  return { sql, params }
}

function expectOwnedOrShared(predicate) {
  expect(predicate.op).toBe('and')
  expect(predicate.preds[0]).toEqual(OWN_SCHEDULES_ONLY)

  const [owned, shared] = predicate.preds[1].preds
  expect(predicate.preds[1].op).toBe('or')
  expect(owned).toEqual({ op: 'eq', col: schedules.userId, val: 7 })
  expect(render(shared)).toEqual(SHARED_WITH_USER)
}

function expectAccessibleSchedule(predicate) {
  expect(predicate.op).toBe('and')
  expect(predicate.preds[0]).toEqual({ op: 'eq', col: schedules.id, val: 1 })
  expectOwnedOrShared(predicate.preds[1])
}

describe('listSchedules', () => {
  it('returns the rows from the DB', async () => {
    const rows = [PUBLIC_SCHEDULE]
    queue = [rows]

    expect(await listSchedules(7)).toEqual(rows)
  })

  it('lists the scheduled queries of the user and the ones shared with them, never the routines of a bot', async () => {
    queue = [[]]

    await listSchedules(7)

    const select = calls.find(call => call.op === 'select')
    expectOwnedOrShared(select.steps.where)
  })

  it('says with how many people each query is shared', async () => {
    queue = [[]]

    await listSchedules(7)

    const select = calls.find(call => call.op === 'select')
    expect(render(select.arg.sharedCount)).toEqual({
      sql: '(select count(*)::int from "schedule_shares" where "schedule_shares"."schedule_id" = "schedules"."id")',
      params: [],
    })
  })

  it('joins the owner to name who shared each query', async () => {
    queue = [[]]

    await listSchedules(7)

    const select = calls.find(call => call.op === 'select')
    expect(select.steps.innerJoin.table).toBe(users)
    expect(select.steps.innerJoin.on).toEqual({ op: 'eq', col: users.id, val: schedules.userId })
  })
})

describe('getSchedule', () => {
  it('returns a scheduled query the user can access, with its owner', async () => {
    const row = { ...PUBLIC_SCHEDULE, userId: 4, isOwner: false }
    queue = [[row]]

    expect(await getSchedule(1, 7)).toEqual(row)
    const select = calls.find(call => call.op === 'select')
    expectAccessibleSchedule(select.steps.where)
    expect(select.steps.innerJoin.table).toBe(users)
    expect(select.steps.limit).toBe(1)
  })

  it('returns null when the schedule does not exist or is neither owned nor shared', async () => {
    queue = [[]]

    expect(await getSchedule(1, 7)).toBeNull()
  })
})

describe('countSchedules', () => {
  it('returns the total', async () => {
    queue = [[{ total: 3 }]]

    expect(await countSchedules(7)).toBe(3)
  })

  it('returns 0 when the query yields no row', async () => {
    queue = [[]]

    expect(await countSchedules(7)).toBe(0)
  })

  it('counts only the scheduled queries of the user, never the shared ones nor the routines of a bot', async () => {
    queue = [[{ total: 0 }]]

    await countSchedules(7)

    const select = calls.find(call => call.op === 'select')
    expect(select.steps.where.preds).toEqual([{ op: 'eq', col: schedules.userId, val: 7 }, OWN_SCHEDULES_ONLY])
  })
})

describe('createSchedule', () => {
  it('inserts the schedule for the given user and returns it with its sharing details', async () => {
    queue = [[{ id: 1 }], [PUBLIC_SCHEDULE]]

    const schedule = await createSchedule(7, SCHEDULE_INPUT)

    expect(schedule).toEqual(PUBLIC_SCHEDULE)
    const insert = calls.find(call => call.op === 'insert')
    expect(insert.steps.values).toEqual({ ...SCHEDULE_INPUT, userId: 7 })
    const select = calls.find(call => call.op === 'select')
    expectAccessibleSchedule(select.steps.where)
  })
})

describe('updateSchedule', () => {
  it('updates the schedule, stamps updatedAt and returns it re-read', async () => {
    queue = [[{ id: 1 }], [PUBLIC_SCHEDULE]]

    const schedule = await updateSchedule(1, 7, SCHEDULE_INPUT)

    expect(schedule).toEqual(PUBLIC_SCHEDULE)
    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject(SCHEDULE_INPUT)
    expect(update.steps.set.updatedAt).toBeInstanceOf(Date)
  })

  it('returns null without reading when the schedule does not exist or is not owned', async () => {
    queue = [[]]

    expect(await updateSchedule(1, 7, SCHEDULE_INPUT)).toBeNull()
    expect(calls.filter(call => call.op === 'select')).toHaveLength(0)
  })

  it('updates only a scheduled query the user owns, never a shared one nor the routine of a bot', async () => {
    queue = [[]]

    await updateSchedule(1, 7, SCHEDULE_INPUT)

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.where).toEqual(OWNED_SCHEDULE)
  })
})

describe('listScheduleShares', () => {
  it('returns the ids of the people a scheduled query of the user is shared with', async () => {
    queue = [[{ id: 1 }], [{ userId: 4 }, { userId: 9 }]]

    expect(await listScheduleShares(1, 7)).toEqual([4, 9])
    const [owned, shares] = calls.filter(call => call.op === 'select')
    expect(owned.steps.where).toEqual(OWNED_SCHEDULE)
    expect(shares.steps.where).toEqual({ op: 'eq', col: scheduleShares.scheduleId, val: 1 })
  })

  it('returns an empty list when the query is shared with nobody', async () => {
    queue = [[{ id: 1 }], []]

    expect(await listScheduleShares(1, 7)).toEqual([])
  })

  it('returns null without reading the shares when the user does not own the query', async () => {
    queue = [[]]

    expect(await listScheduleShares(1, 7)).toBeNull()
    expect(calls.filter(call => call.op === 'select')).toHaveLength(1)
  })
})

describe('setScheduleShares', () => {
  it('replaces the people the query is shared with and returns it re-read', async () => {
    const shared = { ...PUBLIC_SCHEDULE, sharedCount: 2 }
    queue = [[{ id: 1 }], [], [], [shared]]

    expect(await setScheduleShares(1, 7, [4, 9])).toEqual(shared)
    const [locked, reread] = calls.filter(call => call.op === 'select')
    expect(locked.steps.where).toEqual(OWNED_SCHEDULE)
    expect(locked.steps.for).toEqual({ strength: 'update', config: undefined })
    const remove = calls.find(call => call.op === 'delete')
    expect(remove.steps.where).toEqual({ op: 'eq', col: scheduleShares.scheduleId, val: 1 })
    const insert = calls.find(call => call.op === 'insert')
    expect(insert.steps.values).toEqual([
      { scheduleId: 1, userId: 4 },
      { scheduleId: 1, userId: 9 },
    ])
    expectAccessibleSchedule(reread.steps.where)
    expect(calls.map(call => call.op)).toEqual(['select', 'delete', 'insert', 'select'])
  })

  it('unshares from everyone without inserting anything', async () => {
    queue = [[{ id: 1 }], [], [PUBLIC_SCHEDULE]]

    expect(await setScheduleShares(1, 7, [])).toEqual(PUBLIC_SCHEDULE)
    expect(calls.map(call => call.op)).toEqual(['select', 'delete', 'select'])
  })

  it('returns null without touching the shares when the user does not own the query', async () => {
    queue = [[]]

    expect(await setScheduleShares(1, 7, [4])).toBeNull()
    expect(calls.map(call => call.op)).toEqual(['select'])
  })
})

describe('setSchedulePaused', () => {
  it('stores the paused flag and the next run of a scheduled query the user can access', async () => {
    const nextRunAt = new Date('2026-07-28T07:00:00Z')
    const paused = { ...PUBLIC_SCHEDULE, paused: true, nextRunAt }
    queue = [[{ id: 1 }], [paused]]

    const schedule = await setSchedulePaused(1, 7, { paused: true, nextRunAt })

    expect(schedule).toEqual(paused)
    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject({ paused: true, nextRunAt })
    expect(update.steps.set.updatedAt).toBeInstanceOf(Date)
    expectAccessibleSchedule(update.steps.where)
  })

  it('returns null when the schedule does not exist or is neither owned nor shared', async () => {
    queue = [[]]

    expect(await setSchedulePaused(1, 7, { paused: false, nextRunAt: new Date() })).toBeNull()
  })
})

describe('deleteSchedule', () => {
  it('returns true when a row was deleted', async () => {
    queue = [[{ id: 1 }]]

    expect(await deleteSchedule(1, 7)).toBe(true)
  })

  it('returns false when nothing matched', async () => {
    queue = [[]]

    expect(await deleteSchedule(1, 7)).toBe(false)
  })

  it('deletes only a scheduled query the user owns, never a shared one nor the routine of a bot', async () => {
    queue = [[]]

    await deleteSchedule(1, 7)

    const remove = calls.find(call => call.op === 'delete')
    expect(remove.steps.where).toEqual(OWNED_SCHEDULE)
  })
})

describe('claimDueSchedules', () => {
  it('locks the due rows, skipping the ones another worker holds', async () => {
    queue = [[{ id: 1 }, { id: 2 }], [], []]

    await claimDueSchedules(5, () => new Date('2026-07-28T07:00:00Z'))

    const select = calls.find(call => call.op === 'select')
    expect(select.steps.limit).toBe(5)
    expect(select.steps.for).toEqual({ strength: 'update', config: { skipLocked: true } })
  })

  it('advances the next run of every claimed row and returns them', async () => {
    const due = [
      { id: 1, frequency: 'daily' },
      { id: 2, frequency: 'hourly' },
    ]
    const nextRuns = {
      1: new Date('2026-07-28T07:00:00Z'),
      2: new Date('2026-07-27T10:00:00Z'),
    }
    queue = [due, [], []]

    const claimed = await claimDueSchedules(5, schedule => nextRuns[schedule.id])

    expect(claimed).toEqual(due)
    const updates = calls.filter(call => call.op === 'update')
    expect(updates).toHaveLength(2)
    expect(updates[0].steps.set.nextRunAt).toEqual(nextRuns[1])
    expect(updates[1].steps.set.nextRunAt).toEqual(nextRuns[2])
    expect(updates[0].steps.set.lastRunAt).toBeInstanceOf(Date)
  })

  it('leaves paused routines out of the claim', async () => {
    queue = [[]]

    await claimDueSchedules(5, () => new Date())

    const select = calls.find(call => call.op === 'select')
    expect(select.steps.where.preds).toContainEqual({ op: 'eq', col: schedules.paused, val: false })
    expect(select.steps.where.preds[0]).toMatchObject({ op: 'lte', col: schedules.nextRunAt })
  })

  it('deletes a one-off routine instead of rescheduling it, and still returns it to run', async () => {
    const due = [
      { id: 1, frequency: 'once', botId: 4, title: 'Remind me', lastRunAt: null },
      { id: 2, frequency: 'weekdays', botId: 4, title: 'Daily triage', lastRunAt: new Date('2026-07-27T15:00:00Z') },
    ]
    const nextRunFor = vi.fn(() => new Date('2026-07-28T15:00:00Z'))
    queue = [due, [], []]

    const claimed = await claimDueSchedules(5, nextRunFor)

    expect(claimed).toEqual(due)
    const removals = calls.filter(call => call.op === 'delete')
    expect(removals).toHaveLength(1)
    expect(removals[0].steps.where).toEqual({ op: 'eq', col: schedules.id, val: 1 })
    const updates = calls.filter(call => call.op === 'update')
    expect(updates).toHaveLength(1)
    expect(updates[0].steps.where).toEqual({ op: 'eq', col: schedules.id, val: 2 })
    expect(nextRunFor).toHaveBeenCalledTimes(1)
    expect(nextRunFor).toHaveBeenCalledWith(due[1])
  })

  it('updates nothing when no schedule is due', async () => {
    queue = [[]]

    expect(await claimDueSchedules(5, () => new Date())).toEqual([])
    expect(calls.filter(call => call.op === 'update')).toHaveLength(0)
  })
})

describe('markScheduleRun', () => {
  it('stores the status and clears the previous error by default', async () => {
    queue = [[]]

    await markScheduleRun(1, { status: 'ok' })

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject({ lastStatus: 'ok', lastError: null })
    expect(update.steps.set.updatedAt).toBeInstanceOf(Date)
  })

  it('stores the error message when the run failed', async () => {
    queue = [[]]

    await markScheduleRun(1, { status: 'error', error: 'boom' })

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject({ lastStatus: 'error', lastError: 'boom' })
  })
})

describe('markManualScheduleRun', () => {
  it('stores the outcome and stamps the run time without touching the next run', async () => {
    queue = [[]]

    await markManualScheduleRun(1, { status: 'error', error: 'boom' })

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject({ lastStatus: 'error', lastError: 'boom' })
    expect(update.steps.set.lastRunAt).toBeInstanceOf(Date)
    expect(update.steps.set).not.toHaveProperty('nextRunAt')
    expect(update.steps.where).toEqual({ op: 'eq', col: schedules.id, val: 1 })
  })

  it('clears the previous error after a successful run', async () => {
    queue = [[]]

    await markManualScheduleRun(1, { status: 'ok' })

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toMatchObject({ lastStatus: 'ok', lastError: null })
  })
})

describe('markInputChecked', () => {
  it('stores when the input was last read, and nothing else', async () => {
    queue = [[]]
    const checkedAt = new Date('2026-12-15T09:00:00Z')

    await markInputChecked(3, checkedAt)

    const update = calls.find(call => call.op === 'update')
    expect(update.steps.set).toEqual({ inputCheckedAt: checkedAt })
    expect(update.steps.where).toEqual({ op: 'eq', col: schedules.id, val: 3 })
  })
})
