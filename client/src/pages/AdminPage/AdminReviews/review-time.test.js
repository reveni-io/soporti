import { describe, it, expect } from 'vitest'
import { capitalize, describeAgo, formatDuration } from './review-time.js'

describe('describeAgo', () => {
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

describe('capitalize', () => {
  it('upper-cases the first letter only', () => {
    expect(capitalize('yesterday, 2 reviews')).toBe('Yesterday, 2 reviews')
  })
})
