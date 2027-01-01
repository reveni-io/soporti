import { describe, it, expect } from 'vitest'
import { capitalize, describeAgo, formatDuration } from './review-time.js'

const NOW = new Date('2027-01-01T12:00:00Z')

describe('describeAgo', () => {
  it.each([
    ['2027-01-01T11:59:30Z', 'just now'],
    ['2027-01-01T11:48:00Z', '12 min ago'],
    ['2027-01-01T09:00:00Z', '3 h ago'],
    ['2026-12-31T10:00:00Z', 'yesterday'],
    ['2026-12-28T12:00:00Z', '4 days ago'],
    ['2027-01-01T12:00:20Z', 'just now'],
  ])('describes %s as %s', (value, expected) => {
    expect(describeAgo(value, NOW)).toBe(expected)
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
