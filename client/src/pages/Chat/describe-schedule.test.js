import { describe, it, expect } from 'vitest'
import { describeSchedule, formatClock, formatRunTime } from './describe-schedule.js'

describe('describeSchedule', () => {
  it('describes an hourly schedule by its minute', () => {
    expect(describeSchedule({ frequency: 'hourly', minute: 5, hour: null })).toBe('Hourly at :05')
  })

  it('describes a schedule of every few minutes by the minute it counts from', () => {
    expect(describeSchedule({ frequency: 'every_15_minutes', minute: 50 })).toBe('Every 15 minutes from :05')
    expect(describeSchedule({ frequency: 'every_30_minutes', minute: 20 })).toBe('Every 30 minutes from :20')
  })

  it('describes a daily schedule by its local time', () => {
    expect(describeSchedule({ frequency: 'daily', hour: 9, minute: 0 })).toBe('Daily at 09:00')
  })

  it('describes a schedule that runs on working days', () => {
    expect(describeSchedule({ frequency: 'weekdays', hour: 17, minute: 0 })).toBe('Every weekday at 17:00')
  })

  it('describes a schedule that runs once by its date', () => {
    expect(describeSchedule({ frequency: 'once', runDate: '2026-11-20', hour: 9, minute: 5 })).toBe(
      'Once on 2026-11-20 at 09:05'
    )
  })

  it('describes a weekly schedule by its weekday', () => {
    expect(describeSchedule({ frequency: 'weekly', weekday: 1, hour: 8, minute: 30 })).toBe('Weekly on Monday at 08:30')
  })

  it('describes a monthly schedule by its day of the month', () => {
    expect(describeSchedule({ frequency: 'monthly', monthDay: 15, hour: 7, minute: 0 })).toBe(
      'Monthly on day 15 at 07:00'
    )
  })
})

describe('formatClock', () => {
  it('pads the hour and the minute', () => {
    expect(formatClock(7, 5)).toBe('07:05')
  })
})

describe('formatRunTime', () => {
  it('formats a timestamp for display', () => {
    expect(formatRunTime('2026-07-28T07:00:00.000Z')).toContain('2026')
  })

  it('returns an empty string when there is no timestamp', () => {
    expect(formatRunTime(null)).toBe('')
  })
})
