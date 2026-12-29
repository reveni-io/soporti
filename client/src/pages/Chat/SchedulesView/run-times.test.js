import { describe, it, expect } from 'vitest'
import { formatMoment, formatNextRunShort, timezoneCity, todayIn, upcomingRuns } from './run-times.js'

const MONDAY_MORNING = new Date('2026-11-30T08:30:00Z')
const UTC = { timezone: 'UTC' }

function draft(overrides) {
  return { frequency: 'daily', hour: 9, minute: 0, weekday: 1, monthDay: 1, timezone: 'UTC', ...overrides }
}

describe('upcomingRuns', () => {
  it('lists the next daily runs starting today when the time is still ahead', () => {
    expect(upcomingRuns(draft(), { now: MONDAY_MORNING })).toEqual(['Today 09:00', 'Tomorrow 09:00', 'Wed 2 Dec 09:00'])
  })

  it('skips today once its time has passed', () => {
    expect(upcomingRuns(draft({ hour: 8, minute: 0 }), { now: MONDAY_MORNING, count: 1 })).toEqual(['Tomorrow 08:00'])
  })

  it('lists hourly runs at the chosen minute', () => {
    expect(upcomingRuns(draft({ frequency: 'hourly', minute: 15 }), { now: MONDAY_MORNING })).toEqual([
      'Today 09:15',
      'Today 10:15',
      'Today 11:15',
    ])
    expect(upcomingRuns(draft({ frequency: 'hourly', minute: 45 }), { now: MONDAY_MORNING, count: 1 })).toEqual([
      'Today 08:45',
    ])
  })

  it.each([
    ['every_15_minutes', 5, ['Today 08:35', 'Today 08:50', 'Today 09:05']],
    ['every_15_minutes', 50, ['Today 08:35', 'Today 08:50', 'Today 09:05']],
    ['every_15_minutes', 0, ['Today 08:45', 'Today 09:00', 'Today 09:15']],
    ['every_30_minutes', 5, ['Today 08:35', 'Today 09:05', 'Today 09:35']],
  ])('lists the runs of %s counted from minute %i', (frequency, minute, expected) => {
    expect(upcomingRuns(draft({ frequency, minute }), { now: MONDAY_MORNING })).toEqual(expected)
  })

  it.each([
    ['every_15_minutes', 5, '2026-03-29T00:50:00Z', ['Today 03:05', 'Today 03:20', 'Today 03:35']],
    ['every_30_minutes', 5, '2026-03-29T00:50:00Z', ['Today 03:05', 'Today 03:35', 'Today 04:05']],
    ['hourly', 5, '2026-03-29T00:50:00Z', ['Today 03:05', 'Today 04:05', 'Today 05:05']],
    ['every_15_minutes', 5, '2026-10-25T00:50:00Z', ['Today 02:05', 'Today 02:20', 'Today 02:35']],
    ['every_30_minutes', 5, '2026-10-25T00:50:00Z', ['Today 02:05', 'Today 02:35', 'Today 03:05']],
    ['hourly', 5, '2026-10-25T00:50:00Z', ['Today 02:05', 'Today 03:05', 'Today 04:05']],
  ])('keeps the rhythm of %s from minute %i when the clocks change after %s', (frequency, minute, now, expected) => {
    const schedule = draft({ frequency, minute, timezone: 'Europe/Madrid' })

    expect(upcomingRuns(schedule, { now: new Date(now) })).toEqual(expected)
  })

  it('counts the minute in the local hour of a time zone with a half-hour offset', () => {
    const schedule = draft({ frequency: 'hourly', minute: 15, timezone: 'Asia/Kolkata' })

    expect(upcomingRuns(schedule, { now: MONDAY_MORNING, count: 2 })).toEqual(['Today 14:15', 'Today 15:15'])
  })

  it('jumps over the weekend for a weekdays schedule', () => {
    const friday = new Date('2026-12-04T10:00:00Z')

    expect(upcomingRuns(draft({ frequency: 'weekdays' }), { now: friday, count: 2 })).toEqual([
      'Mon 7 Dec 09:00',
      'Tue 8 Dec 09:00',
    ])
  })

  it('runs a weekly schedule on its weekday and a monthly one on its day', () => {
    expect(upcomingRuns(draft({ frequency: 'weekly', weekday: 5 }), { now: MONDAY_MORNING, count: 2 })).toEqual([
      'Fri 4 Dec 09:00',
      'Fri 11 Dec 09:00',
    ])
    expect(upcomingRuns(draft({ frequency: 'monthly', monthDay: 1 }), { now: MONDAY_MORNING, count: 2 })).toEqual([
      'Tomorrow 09:00',
      'Fri 1 Jan 09:00',
    ])
  })

  it('reads the wall clock of the schedule time zone', () => {
    const lateEveningInUtc = new Date('2026-11-30T23:30:00Z')

    expect(upcomingRuns(draft({ timezone: 'Europe/Madrid' }), { now: lateEveningInUtc, count: 1 })).toEqual([
      'Today 09:00',
    ])
  })
})

describe('formatMoment', () => {
  it('names today, yesterday and older days', () => {
    expect(formatMoment('2026-11-30T07:05:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Today 07:05')
    expect(formatMoment('2026-11-29T21:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Yesterday 21:00')
    expect(formatMoment('2026-11-20T09:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Fri 20 Nov 09:00')
  })
})

describe('formatNextRunShort', () => {
  it('counts the minutes to a run within the hour', () => {
    expect(formatNextRunShort('2026-11-30T08:55:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('in 25 min')
    expect(formatNextRunShort('2026-11-30T08:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Due')
  })

  it('shows the time today, tomorrow, the weekday this week and the date after that', () => {
    expect(formatNextRunShort('2026-11-30T17:30:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('17:30')
    expect(formatNextRunShort('2026-12-01T09:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Tomorrow')
    expect(formatNextRunShort('2026-12-04T09:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('Fri')
    expect(formatNextRunShort('2026-12-14T09:00:00Z', { now: MONDAY_MORNING, ...UTC })).toBe('14 Dec')
  })
})

describe('timezoneCity', () => {
  it('names the city of a time zone', () => {
    expect(timezoneCity('America/New_York')).toBe('New York')
    expect(timezoneCity('UTC')).toBe('UTC')
  })
})

describe('upcomingRuns for a one-off routine', () => {
  it('lists the single run while it is ahead', () => {
    const once = draft({ frequency: 'once', runDate: '2026-12-02', hour: 9 })

    expect(upcomingRuns(once, { now: MONDAY_MORNING })).toEqual(['Wed 2 Dec 09:00'])
  })

  it('lists nothing once the moment has passed or no day is picked', () => {
    const past = draft({ frequency: 'once', runDate: '2026-11-30', hour: 8 })
    const unset = draft({ frequency: 'once', runDate: '' })

    expect(upcomingRuns(past, { now: MONDAY_MORNING })).toEqual([])
    expect(upcomingRuns(unset, { now: MONDAY_MORNING })).toEqual([])
  })
})

describe('todayIn', () => {
  it('gives the date of the time zone, not the one of UTC', () => {
    const now = new Date('2026-11-30T23:30:00Z')

    expect(todayIn('UTC', now)).toBe('2026-11-30')
    expect(todayIn('Europe/Madrid', now)).toBe('2026-12-01')
  })
})
