import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildScheduledTrigger, findScheduledItems } from './schedule-trigger.js'
import { SCHEDULE_WEEKLY } from '../constants.js'

describe('findScheduledItems', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts the flow once when its time has come, with when it last ran', async () => {
    const weeklyFriday = { values: { repeats: SCHEDULE_WEEKLY, day: 5, at: '13:00', timezone: 'Europe/Madrid' } }

    vi.setSystemTime(new Date('2026-12-18T12:03:00Z'))

    const result = await findScheduledItems(7, weeklyFriday, new Date('2026-12-11T12:00:00Z'))

    expect(result).toEqual({
      items: [
        {
          key: 'run:2026-12-18T12:00:00.000Z',
          trigger: { at: '2026-12-18T12:00:00.000Z', since: '2026-12-11T12:00:00.000Z' },
        },
      ],
      checkedUntil: null,
    })
  })

  it('waits and keeps the last check while its time has not come', async () => {
    const weeklyFriday = { values: { repeats: SCHEDULE_WEEKLY, day: 5, at: '13:00', timezone: 'Europe/Madrid' } }
    const lastFriday = new Date('2026-12-11T12:00:00Z')

    vi.setSystemTime(new Date('2026-12-18T11:58:00Z'))

    expect(await findScheduledItems(7, weeklyFriday, lastFriday)).toEqual({ items: [], checkedUntil: lastFriday })
  })
})

describe('buildScheduledTrigger', () => {
  it('leaves since empty when the flow never ran', () => {
    expect(buildScheduledTrigger(new Date('2026-12-18T12:00:00Z'), null)).toEqual({
      at: '2026-12-18T12:00:00.000Z',
      since: '',
    })
  })
})
