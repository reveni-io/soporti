import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  capitalize,
  describeAgo,
  formatClock,
  formatDayAndClock,
  formatDuration,
  formatElapsed,
  formatPreciseDuration,
  formatPreciseElapsed,
  formatWhen,
} from './review-time.js'

const NOW = new Date('2027-01-01T12:00:00Z')

const ZONE_WITH_CLOCKS_BACK = 'Europe/Madrid'

describe('describeAgo', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    [new Date(2027, 0, 1, 11, 59, 30), new Date(2027, 0, 1, 12), 'just now'],
    [new Date(2027, 0, 1, 11, 48), new Date(2027, 0, 1, 12), '12 min ago'],
    [new Date(2027, 0, 1, 9), new Date(2027, 0, 1, 12), '3 h ago'],
    [new Date(2026, 11, 31, 23, 30), new Date(2027, 0, 1, 1, 30), '2 h ago'],
    [new Date(2026, 11, 31, 10), new Date(2027, 0, 1, 12), 'yesterday'],
    [new Date(2026, 11, 30, 23, 50), new Date(2027, 0, 1, 0, 10), '2 days ago'],
    [new Date(2026, 11, 28, 12), new Date(2027, 0, 1, 12), '4 days ago'],
    [new Date(2027, 0, 1, 12, 0, 20), new Date(2027, 0, 1, 12), 'just now'],
  ])('describes %s, seen at %s, as %s', (value, now, expected) => {
    expect(describeAgo(value, now)).toBe(expected)
  })

  it('counts hours over a day that lasts 25 hours because the clocks went back', () => {
    vi.stubEnv('TZ', ZONE_WITH_CLOCKS_BACK)

    expect(describeAgo('2026-10-24T22:05:00Z', '2026-10-25T22:55:00Z')).toBe('24 h ago')
  })
})

describe('formatDuration', () => {
  it.each([
    [45_000, '45 s'],
    [6 * 60_000 + 5000, '6 min'],
    [65 * 60_000, '1 h 5 min'],
  ])('formats %d ms as %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected)
  })
})

describe('formatWhen', () => {
  it('gives only the time for today', () => {
    const today = new Date(2027, 0, 1, 11, 51)

    expect(formatWhen(today, new Date(2027, 0, 1, 12))).toBe(formatClock(today))
  })

  it('adds the day for an earlier one of the same year and leaves the year out', () => {
    const earlier = new Date(2027, 2, 13, 12)
    const when = formatWhen(earlier, new Date(2027, 2, 15, 12))

    expect(when).toContain(formatClock(earlier))
    expect(when).not.toBe(formatClock(earlier))
    expect(when).not.toContain('2027')
  })

  it('adds the year for a day of an earlier year', () => {
    const lastYear = new Date(2026, 11, 30, 12)
    const when = formatWhen(lastYear, new Date(2027, 0, 1, 12))

    expect(when).toContain(formatClock(lastYear))
    expect(when).toContain('2026')
  })
})

describe('formatPreciseDuration', () => {
  it('keeps the seconds under an hour', () => {
    expect(formatPreciseDuration(48_000)).toBe('48 s')
    expect(formatPreciseDuration(190_000)).toBe('3 min 10 s')
    expect(formatPreciseDuration(120_000)).toBe('2 min')
    expect(formatPreciseDuration(3_720_000)).toBe('1 h 2 min')
  })
})

describe('formatPreciseElapsed', () => {
  it('keeps the seconds of the time between two moments and never goes below zero', () => {
    expect(formatPreciseElapsed('2027-01-01T11:56:50Z', NOW)).toBe('3 min 10 s')
    expect(formatPreciseElapsed('2027-01-01T12:00:00.100Z', NOW)).toBe('0 s')
  })
})

describe('formatElapsed', () => {
  it('formats the time between two moments and never goes below zero', () => {
    expect(formatElapsed('2027-01-01T11:54:00Z', NOW)).toBe('6 min')
    expect(formatElapsed('2027-01-01T12:01:00Z', NOW)).toBe('0 s')
  })
})

describe('formatDayAndClock', () => {
  it('names today and yesterday, and the day before that by its date, always with the time', () => {
    const now = new Date(2027, 0, 2, 12)
    const today = new Date(2027, 0, 2, 9, 5)
    const yesterday = new Date(2027, 0, 1, 10, 13)
    const earlier = new Date(2026, 11, 28, 16, 40)

    expect(formatDayAndClock(today, now)).toBe(`today at ${formatClock(today)}`)
    expect(formatDayAndClock(yesterday, now)).toBe(`yesterday at ${formatClock(yesterday)}`)
    expect(formatDayAndClock(earlier, now)).toMatch(new RegExp(`2026 at ${formatClock(earlier)}$`))
    expect(formatDayAndClock(new Date(2027, 0, 1, 10, 13), new Date(2027, 2, 15, 12))).not.toContain('2027')
  })
})

describe('capitalize', () => {
  it('upper-cases the first letter only', () => {
    expect(capitalize('yesterday, 2 reviews')).toBe('Yesterday, 2 reviews')
  })
})
