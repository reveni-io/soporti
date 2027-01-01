import { describe, it, expect } from 'vitest'
import {
  channelLabel,
  formatHour,
  formatLongDay,
  formatLongMonth,
  formatMonth,
  formatNames,
  formatNumber,
  formatPeriod,
  formatShortDay,
  formatWorkWeeks,
  timeZoneCity,
} from './wrapped-format.js'

describe('formatNumber', () => {
  it('groups thousands and rounds to whole numbers by default', () => {
    expect(formatNumber(48213)).toBe('48,213')
    expect(formatNumber(2047.6)).toBe('2,048')
  })

  it('keeps the requested decimals', () => {
    expect(formatNumber(0.8, 1)).toBe('0.8')
    expect(formatNumber(16, 1)).toBe('16.0')
  })
})

describe('date formatting', () => {
  it('formats days day-first in long and short form', () => {
    expect(formatLongDay('2031-03-03')).toBe('3 March')
    expect(formatShortDay('2031-04-30')).toBe('30 Apr')
    expect(formatShortDay('2031-09-28')).toBe('28 Sep')
  })

  it('formats a month by its short and long name', () => {
    expect(formatMonth('2031-10')).toBe('Oct')
    expect(formatMonth('2031-09')).toBe('Sep')
    expect(formatLongMonth('2031-10')).toBe('October')
  })

  it('formats an hour of the day on the clock', () => {
    expect(formatHour(9)).toBe('09:00')
    expect(formatHour(13)).toBe('13:00')
  })
})

describe('formatPeriod', () => {
  it('names the length of the period in whole months', () => {
    expect(formatPeriod('2031-03-03', '2031-06-27')).toBe('Four months')
    expect(formatPeriod('2031-03-01', '2031-03-20')).toBe('One month')
    expect(formatPeriod('2031-01-01', '2031-12-31')).toBe('A year')
    expect(formatPeriod('2030-01-01', '2031-12-31')).toBe('A year')
  })
})

describe('timeZoneCity', () => {
  it('names the city of a time zone', () => {
    expect(timeZoneCity('Europe/Lisbon')).toBe('Lisbon')
    expect(timeZoneCity('America/New_York')).toBe('New York')
  })
})

describe('formatNames', () => {
  it('joins the names into a plain list', () => {
    expect(formatNames(['Ada Lovelace'])).toBe('Ada Lovelace')
    expect(formatNames(['Ada Lovelace', 'Grace Hopper'])).toBe('Ada Lovelace and Grace Hopper')
    expect(formatNames(['Ada Lovelace', 'Grace Hopper', 'Alan Turing'])).toBe(
      'Ada Lovelace, Grace Hopper and Alan Turing'
    )
  })
})

describe('formatNames with an older edition', () => {
  it('shows numeric winners as text instead of failing', () => {
    expect(formatNames([5, 2])).toBe('5 and 2')
  })
})

describe('channelLabel', () => {
  it('names the known channels and falls back to the id', () => {
    expect(channelLabel('pr_review')).toBe('Pull request reviews')
    expect(channelLabel('pr_review_reply')).toBe('Review replies')
    expect(channelLabel('mcp')).toBe('MCP')
    expect(channelLabel('carrier_pigeon')).toBe('carrier_pigeon')
  })
})

describe('formatWorkWeeks', () => {
  it('turns agent hours into 40-hour working weeks', () => {
    expect(formatWorkWeeks(276)).toBe('Almost 7 working weeks')
    expect(formatWorkWeeks(330)).toBe('Over 8 working weeks')
    expect(formatWorkWeeks(80)).toBe('2 working weeks')
  })
})
