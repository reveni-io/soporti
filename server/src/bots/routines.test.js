import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../db/routines.js', () => ({ getRoutine: vi.fn(), updateRoutine: vi.fn() }))
vi.mock('../db/schedule-input-items.js', () => ({ resetInputProgress: vi.fn() }))

const { getRoutine, updateRoutine } = await import('../db/routines.js')
const { resetInputProgress } = await import('../db/schedule-input-items.js')
const { changeRoutine, describeRoutineSchedule, describeRunTime, parseRoutineInput } = await import('./routines.js')

const MADRID = 'Europe/Madrid'
const NOW = new Date('2026-11-17T10:00:00Z')

const WEEKDAYS_INPUT = {
  title: '  Ticket triage  ',
  instruction: '  Review the new Zendesk tickets.  ',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  date: null,
}

function parse(overrides) {
  return parseRoutineInput({ ...WEEKDAYS_INPUT, ...overrides }, { timezone: MADRID, now: NOW })
}

describe('parseRoutineInput', () => {
  it('returns the trimmed routine with its time zone', () => {
    expect(parse()).toEqual({
      value: {
        title: 'Ticket triage',
        instruction: 'Review the new Zendesk tickets.',
        frequency: 'weekdays',
        minute: 0,
        hour: 17,
        weekday: null,
        monthDay: null,
        runDate: null,
        timezone: MADRID,
      },
    })
  })

  it('accepts every frequency of a scheduled query too', () => {
    expect(parse({ frequency: 'hourly', hour: null }).value).toMatchObject({ frequency: 'hourly', hour: null })
    expect(parse({ frequency: 'every_15_minutes', minute: 50 }).value).toMatchObject({ minute: 5, hour: null })
    expect(parse({ frequency: 'every_30_minutes', minute: 50 }).value).toMatchObject({ minute: 20, hour: null })
    expect(parse({ frequency: 'daily' }).value).toMatchObject({ frequency: 'daily', hour: 17 })
    expect(parse({ frequency: 'weekly', weekday: 5 }).value).toMatchObject({ frequency: 'weekly', weekday: 5 })
    expect(parse({ frequency: 'monthly', monthDay: 1 }).value).toMatchObject({ frequency: 'monthly', monthDay: 1 })
  })

  it('keeps the date of a one-off routine set in the future', () => {
    expect(parse({ frequency: 'once', date: '2026-11-20', hour: 9 }).value).toMatchObject({
      frequency: 'once',
      hour: 9,
      runDate: '2026-11-20',
    })
  })

  it('drops a date given to a routine that is not one-off', () => {
    expect(parse({ date: '2026-11-20' }).value.runDate).toBeNull()
  })

  it('requires a title and an instruction', () => {
    expect(parse({ title: ' ' })).toEqual({ error: 'The title is required.' })
    expect(parse({ instruction: null })).toEqual({ error: 'The instruction is required.' })
  })

  it('limits the title to 80 characters and the instruction to 150000', () => {
    expect(parse({ title: 'x'.repeat(81) })).toEqual({ error: 'The title is too long (max 80 characters).' })
    expect(parse({ instruction: 'x'.repeat(150_001) })).toEqual({
      error: 'The instruction is too long (max 150000 characters).',
    })
  })

  it('rejects an unknown frequency', () => {
    expect(parse({ frequency: 'yearly' }).error).toBe(
      'Frequency must be one of: hourly, every_15_minutes, every_30_minutes, daily, weekdays, weekly, monthly, once.'
    )
  })

  it('validates the time like a scheduled query', () => {
    expect(parse({ minute: 75 }).error).toMatch(/minute/i)
    expect(parse({ hour: 24 }).error).toMatch(/hour/i)
    expect(parse({ frequency: 'once', date: '2026-11-20', hour: null }).error).toMatch(/hour/i)
  })

  it('requires a date written as YYYY-MM-DD for a one-off routine', () => {
    expect(parse({ frequency: 'once', date: null }).error).toBe('A one-off routine needs a date written as YYYY-MM-DD.')
    expect(parse({ frequency: 'once', date: '20/11/2026' }).error).toBe(
      'A one-off routine needs a date written as YYYY-MM-DD.'
    )
  })

  it('rejects a date that does not exist in the calendar', () => {
    expect(parse({ frequency: 'once', date: '2026-02-30' }).error).toBe('2026-02-30 is not a valid calendar date.')
    expect(parse({ frequency: 'once', date: '2026-13-01' }).error).toBe('2026-13-01 is not a valid calendar date.')
  })

  it('rejects a one-off routine whose moment has already passed in its time zone', () => {
    expect(parse({ frequency: 'once', date: '2026-11-17', hour: 11, minute: 0 }).error).toBe(
      'A one-off routine must be set for a date and time in the future.'
    )
    expect(parse({ frequency: 'once', date: '2026-11-17', hour: 11, minute: 1 }).value.runDate).toBe('2026-11-17')
  })
})

describe('describeRoutineSchedule', () => {
  const base = { minute: 5, hour: 17, weekday: null, monthDay: null, runDate: null, timezone: MADRID }

  it('describes every frequency in words, with its time zone', () => {
    expect(describeRoutineSchedule({ ...base, frequency: 'every_15_minutes' })).toBe(
      'every 15 minutes from :05 (Europe/Madrid)'
    )
    expect(describeRoutineSchedule({ ...base, frequency: 'every_30_minutes' })).toBe(
      'every 30 minutes from :05 (Europe/Madrid)'
    )
    expect(describeRoutineSchedule({ ...base, frequency: 'hourly' })).toBe('every hour at :05 (Europe/Madrid)')
    expect(describeRoutineSchedule({ ...base, frequency: 'daily' })).toBe('every day at 17:05 (Europe/Madrid)')
    expect(describeRoutineSchedule({ ...base, frequency: 'weekdays', minute: 0 })).toBe(
      'every weekday at 17:00 (Europe/Madrid)'
    )
    expect(describeRoutineSchedule({ ...base, frequency: 'weekly', weekday: 1 })).toBe(
      'every Monday at 17:05 (Europe/Madrid)'
    )
    expect(describeRoutineSchedule({ ...base, frequency: 'monthly', monthDay: 15 })).toBe(
      'on day 15 of every month at 17:05 (Europe/Madrid)'
    )
    expect(describeRoutineSchedule({ ...base, frequency: 'once', runDate: '2026-11-20', hour: 9, minute: 0 })).toBe(
      'once on 2026-11-20 at 09:00 (Europe/Madrid)'
    )
  })
})

describe('describeRunTime', () => {
  it('gives the weekday, the local date and the local time in the zone', () => {
    expect(describeRunTime(new Date('2026-11-20T08:00:00Z'), MADRID)).toBe('Friday 2026-11-20 at 09:00 (Europe/Madrid)')
  })

  it('accepts a timestamp string as stored in the database', () => {
    expect(describeRunTime('2026-07-20T15:30:00.000Z', MADRID)).toBe('Monday 2026-07-20 at 17:30 (Europe/Madrid)')
  })
})

describe('changeRoutine', () => {
  const SCOPE = { botId: 4, userId: 7 }
  const STORED = {
    id: 9,
    title: 'Ticket triage',
    instruction: 'Review the new tickets.',
    frequency: 'daily',
    minute: 0,
    hour: 17,
    weekday: null,
    monthDay: null,
    runDate: null,
    timezone: MADRID,
    paused: true,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    getRoutine.mockResolvedValue(STORED)
    updateRoutine.mockImplementation(async (id, _scope, routine) => ({ id, ...routine }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('restarts the input window when a new input picks other items, and not when the input is left out', async () => {
    const input = { source: 'gmail', mode: 'each', query: 'label:legal' }
    getRoutine.mockResolvedValue({ ...STORED, input })

    await changeRoutine(9, SCOPE, { changes: { title: 'Legal' }, timezone: MADRID })
    await changeRoutine(9, SCOPE, { changes: {}, timezone: MADRID, input: { ...input, mode: 'all' } })
    expect(resetInputProgress).not.toHaveBeenCalled()

    await changeRoutine(9, SCOPE, { changes: {}, timezone: MADRID, input: null })
    expect(resetInputProgress).toHaveBeenCalledTimes(1)
    expect(resetInputProgress).toHaveBeenCalledWith(9)
  })

  it('merges only the given fields, recomputes the next run and keeps the paused state', async () => {
    const result = await changeRoutine(9, SCOPE, { changes: { title: 'New title', hour: null }, timezone: MADRID })

    expect(result.value).toMatchObject({ id: 9, title: 'New title', hour: 17, paused: true })
    expect(updateRoutine).toHaveBeenCalledTimes(1)
    expect(updateRoutine.mock.calls[0][2].nextRunAt).toEqual(new Date('2026-11-17T16:00:00Z'))
  })

  it('returns the routine as it was before the change next to the updated one', async () => {
    const result = await changeRoutine(9, SCOPE, { changes: { paused: false }, timezone: MADRID, paused: false })

    expect(result.previous).toEqual(STORED)
    expect(result.value).toMatchObject({ id: 9, title: 'Ticket triage', paused: false })
  })

  it('uses the time zone it is given', async () => {
    await changeRoutine(9, SCOPE, { changes: {}, timezone: 'America/New_York' })

    expect(updateRoutine.mock.calls[0][2]).toMatchObject({
      timezone: 'America/New_York',
      nextRunAt: new Date('2026-11-17T22:00:00Z'),
    })
  })

  it('sets the paused state when it is given', async () => {
    await changeRoutine(9, SCOPE, { changes: {}, timezone: MADRID, paused: false })

    expect(updateRoutine.mock.calls[0][2].paused).toBe(false)
  })

  it('returns a null value without writing when the routine is missing', async () => {
    getRoutine.mockResolvedValue(null)

    expect(await changeRoutine(9, SCOPE, { changes: {}, timezone: MADRID })).toEqual({ value: null })
    expect(updateRoutine).not.toHaveBeenCalled()
  })

  it('returns a null value when the routine vanished before the write', async () => {
    updateRoutine.mockResolvedValue(null)

    expect(await changeRoutine(9, SCOPE, { changes: {}, timezone: MADRID })).toEqual({ value: null })
  })

  it('returns the error without writing when the merged input is invalid', async () => {
    const result = await changeRoutine(9, SCOPE, { changes: { title: '  ' }, timezone: MADRID })

    expect(result).toEqual({ error: 'The title is required.' })
    expect(updateRoutine).not.toHaveBeenCalled()
  })

  it('keeps the stored date of a one-off routine when no date is given', async () => {
    getRoutine.mockResolvedValue({ ...STORED, frequency: 'once', runDate: '2026-12-02' })

    await changeRoutine(9, SCOPE, { changes: { hour: 8 }, timezone: MADRID })

    expect(updateRoutine.mock.calls[0][2]).toMatchObject({ frequency: 'once', runDate: '2026-12-02', hour: 8 })
  })
})
