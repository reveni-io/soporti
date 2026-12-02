import { describe, it, expect } from 'vitest'
import { parsePaused, resumedRunAt } from './pause.js'

const DAILY_SCHEDULE = {
  frequency: 'daily',
  minute: 0,
  hour: 9,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
  nextRunAt: new Date('2020-01-01T08:00:00Z'),
}

describe('parsePaused', () => {
  it('accepts true and false', () => {
    expect(parsePaused({ paused: true })).toEqual({ value: true })
    expect(parsePaused({ paused: false })).toEqual({ value: false })
  })

  it('rejects anything that is not a boolean', () => {
    expect(parsePaused({ paused: 'true' })).toEqual({ error: 'Paused must be true or false.' })
    expect(parsePaused(undefined)).toEqual({ error: 'Paused must be true or false.' })
  })
})

describe('resumedRunAt', () => {
  it('keeps the stored next run when pausing', () => {
    expect(resumedRunAt(DAILY_SCHEDULE, true)).toBe(DAILY_SCHEDULE.nextRunAt)
  })

  it('moves the next run to the upcoming occurrence when resuming', () => {
    expect(resumedRunAt(DAILY_SCHEDULE, false).getTime()).toBeGreaterThan(Date.now())
  })
})
