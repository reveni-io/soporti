import { describe, it, expect } from 'vitest'
import { computeNextRun, isValidTimezone, parseTimezone } from './next-run.js'

const MADRID = 'Europe/Madrid'
const KOLKATA = 'Asia/Kolkata'
const MINUTE_MS = 60_000

function madridSchedule(overrides) {
  return { timezone: MADRID, minute: 0, hour: null, weekday: null, monthDay: null, ...overrides }
}

describe('computeNextRun', () => {
  describe('hourly', () => {
    it('returns the next occurrence of the minute within the same hour', () => {
      const schedule = madridSchedule({ frequency: 'hourly', minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-03-10T08:05:00Z'))

      expect(next.toISOString()).toBe('2026-03-10T08:30:00.000Z')
    })

    it('rolls over to the next hour once the minute has passed', () => {
      const schedule = madridSchedule({ frequency: 'hourly', minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-03-10T08:30:00Z'))

      expect(next.toISOString()).toBe('2026-03-10T09:30:00.000Z')
    })

    it('honours a time zone with a half-hour offset', () => {
      const schedule = { ...madridSchedule({ frequency: 'hourly', minute: 15 }), timezone: KOLKATA }

      const next = computeNextRun(schedule, new Date('2026-03-10T08:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-10T08:45:00.000Z')
    })
  })

  describe('every 15 and every 30 minutes', () => {
    it.each([
      ['every_15_minutes', 5, '2026-03-10T08:00:00Z', '2026-03-10T08:05:00.000Z'],
      ['every_15_minutes', 5, '2026-03-10T08:05:00Z', '2026-03-10T08:20:00.000Z'],
      ['every_15_minutes', 5, '2026-03-10T08:04:59Z', '2026-03-10T08:05:00.000Z'],
      ['every_15_minutes', 5, '2026-03-10T08:52:10Z', '2026-03-10T09:05:00.000Z'],
      ['every_15_minutes', 50, '2026-03-10T08:00:00Z', '2026-03-10T08:05:00.000Z'],
      ['every_30_minutes', 5, '2026-03-10T08:05:30Z', '2026-03-10T08:35:00.000Z'],
      ['every_30_minutes', 0, '2026-03-10T23:30:00Z', '2026-03-11T00:00:00.000Z'],
    ])('runs %s counted from minute %i: after %s comes %s', (frequency, minute, from, expected) => {
      expect(computeNextRun(madridSchedule({ frequency, minute }), new Date(from)).toISOString()).toBe(expected)
    })

    it.each([
      ['every_15_minutes', '2026-10-24T22:00:00Z', '2026-10-25T23:00:00Z', 100],
      ['every_30_minutes', '2026-10-24T22:00:00Z', '2026-10-25T23:00:00Z', 50],
      ['every_15_minutes', '2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z', 92],
      ['every_30_minutes', '2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z', 46],
    ])('keeps %s going through the Madrid day of a clock change (%s to %s)', (frequency, start, end, expected) => {
      const schedule = madridSchedule({ frequency, minute: 5 })
      const dayEnd = new Date(end)
      let runs = 0

      for (let run = computeNextRun(schedule, new Date(start)); run < dayEnd; run = computeNextRun(schedule, run)) {
        runs += 1
      }

      expect(runs).toBe(expected)
    })

    it.each([
      [MADRID, 0],
      [KOLKATA, 30],
      ['Asia/Kathmandu', 45],
      ['America/New_York', 0],
    ])('always lands on the next local slot in %s, never in the past', (timezone, offsetMinute) => {
      for (const [frequency, interval] of [
        ['every_15_minutes', 15],
        ['every_30_minutes', 30],
      ]) {
        for (const day of ['2026-03-08T05:00:07Z', '2026-03-29T00:00:07Z', '2026-10-25T00:00:07Z']) {
          for (let step = 0; step < 180; step += 7) {
            const from = new Date(new Date(day).getTime() + step * MINUTE_MS)
            const minute = step % 60
            const next = computeNextRun({ frequency, minute, timezone }, from)
            const localMinute = (next.getUTCMinutes() + offsetMinute) % 60

            expect(next.getTime()).toBeGreaterThan(from.getTime())
            expect(next.getTime() - from.getTime()).toBeLessThanOrEqual(interval * MINUTE_MS)
            expect(localMinute % interval).toBe(minute % interval)
          }
        }
      }
    })
  })

  describe('daily', () => {
    it('returns today at the local time when it is still ahead', () => {
      const schedule = madridSchedule({ frequency: 'daily', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-03-10T06:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-10T08:00:00.000Z')
    })

    it('returns tomorrow at the local time once it has passed', () => {
      const schedule = madridSchedule({ frequency: 'daily', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-03-10T08:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-11T08:00:00.000Z')
    })

    it('keeps the local wall time across a daylight-saving change', () => {
      const schedule = madridSchedule({ frequency: 'daily', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-03-28T09:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-29T07:00:00.000Z')
    })

    it('does not skip a day when the daylight-saving change happens overnight', () => {
      const schedule = madridSchedule({ frequency: 'daily', hour: 23, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-03-28T22:35:00Z'))

      expect(next.toISOString()).toBe('2026-03-29T21:30:00.000Z')
    })

    it('moves a local time that does not exist forward past the gap', () => {
      const schedule = madridSchedule({ frequency: 'daily', hour: 2, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-03-28T23:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-29T01:30:00.000Z')
    })
  })

  describe('weekly', () => {
    it('returns the coming weekday at the local time', () => {
      const schedule = madridSchedule({ frequency: 'weekly', weekday: 1, hour: 8, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-07-22T10:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-27T06:30:00.000Z')
    })

    it('returns today when the weekday matches and the time is still ahead', () => {
      const schedule = madridSchedule({ frequency: 'weekly', weekday: 1, hour: 8, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-07-27T05:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-27T06:30:00.000Z')
    })

    it('jumps a full week when the weekday matches but the time has passed', () => {
      const schedule = madridSchedule({ frequency: 'weekly', weekday: 1, hour: 8, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-07-27T06:30:00Z'))

      expect(next.toISOString()).toBe('2026-08-03T06:30:00.000Z')
    })
  })

  describe('monthly', () => {
    it('returns this month when the day is still ahead', () => {
      const schedule = madridSchedule({ frequency: 'monthly', monthDay: 15, hour: 7, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-10T00:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-15T05:00:00.000Z')
    })

    it('rolls into the next month when the day has passed', () => {
      const schedule = madridSchedule({ frequency: 'monthly', monthDay: 15, hour: 7, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-20T00:00:00Z'))

      expect(next.toISOString()).toBe('2026-08-15T05:00:00.000Z')
    })

    it('rolls from December into January of the next year', () => {
      const schedule = madridSchedule({ frequency: 'monthly', monthDay: 1, hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-12-05T00:00:00Z'))

      expect(next.toISOString()).toBe('2027-01-01T08:00:00.000Z')
    })

    it('lands on the same day of February', () => {
      const schedule = madridSchedule({ frequency: 'monthly', monthDay: 28, hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-02-01T00:00:00Z'))

      expect(next.toISOString()).toBe('2026-02-28T08:00:00.000Z')
    })
  })

  describe('weekdays', () => {
    it('returns today at the local time when it is a working day and the time is still ahead', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 17, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-22T10:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-22T15:00:00.000Z')
    })

    it('returns the next working day once the time has passed', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 17, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-22T15:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-23T15:00:00.000Z')
    })

    it('jumps from Friday to Monday', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 17, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-24T16:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-27T15:00:00.000Z')
    })

    it('skips the rest of the weekend when it starts on a Saturday', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 17, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-07-25T08:00:00Z'))

      expect(next.toISOString()).toBe('2026-07-27T15:00:00.000Z')
    })

    it('keeps the local wall time when daylight saving starts over the weekend', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-03-27T09:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-30T07:00:00.000Z')
    })

    it('keeps the local wall time when daylight saving ends over the weekend', () => {
      const schedule = madridSchedule({ frequency: 'weekdays', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-10-23T08:00:00Z'))

      expect(next.toISOString()).toBe('2026-10-26T08:00:00.000Z')
    })
  })

  describe('once', () => {
    it('returns the instant of the date and local time', () => {
      const schedule = madridSchedule({ frequency: 'once', runDate: '2026-11-20', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-11-17T10:00:00Z'))

      expect(next.toISOString()).toBe('2026-11-20T08:00:00.000Z')
    })

    it('uses the offset in force on that date, not on the reference date', () => {
      const schedule = madridSchedule({ frequency: 'once', runDate: '2026-03-30', hour: 9, minute: 30 })

      const next = computeNextRun(schedule, new Date('2026-03-20T10:00:00Z'))

      expect(next.toISOString()).toBe('2026-03-30T07:30:00.000Z')
    })

    it('returns the instant as it is even when it has already passed', () => {
      const schedule = madridSchedule({ frequency: 'once', runDate: '2026-11-20', hour: 9, minute: 0 })

      const next = computeNextRun(schedule, new Date('2026-11-21T10:00:00Z'))

      expect(next.toISOString()).toBe('2026-11-20T08:00:00.000Z')
    })
  })

  it('never returns an instant equal to the reference time', () => {
    const schedule = madridSchedule({ frequency: 'daily', hour: 10, minute: 0 })
    const from = new Date('2026-07-27T08:00:00Z')

    const next = computeNextRun(schedule, from)

    expect(next.getTime()).toBeGreaterThan(from.getTime())
  })
})

describe('isValidTimezone', () => {
  it('accepts an IANA time zone name', () => {
    expect(isValidTimezone(MADRID)).toBe(true)
  })

  it('rejects an unknown name', () => {
    expect(isValidTimezone('Mars/Olympus')).toBe(false)
  })

  it('rejects a non-string or empty value', () => {
    expect(isValidTimezone(undefined)).toBe(false)
    expect(isValidTimezone('')).toBe(false)
  })
})

describe('parseTimezone', () => {
  it('reads a missing time zone as none', () => {
    expect(parseTimezone(undefined)).toEqual({ value: null })
    expect(parseTimezone(null)).toEqual({ value: null })
  })

  it('accepts an IANA time zone name', () => {
    expect(parseTimezone(MADRID)).toEqual({ value: MADRID })
  })

  it('rejects an unknown name', () => {
    expect(parseTimezone('Mars/Olympus')).toEqual({ error: 'Timezone must be a valid IANA time zone name.' })
  })
})
