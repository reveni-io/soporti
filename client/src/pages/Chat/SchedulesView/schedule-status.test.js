import { describe, it, expect } from 'vitest'
import { describeRow, runsReloadKey, scheduleStatus, sharedWithLabel } from './schedule-status.js'

const DAILY = { frequency: 'daily', hour: 9, minute: 0, paused: false, running: false, lastStatus: 'ok' }

describe('scheduleStatus', () => {
  it('ranks a running schedule first, then a paused one, then a failing one', () => {
    expect(scheduleStatus({ ...DAILY, running: true, paused: true })).toBe('running')
    expect(scheduleStatus({ ...DAILY, paused: true, lastStatus: 'error' })).toBe('paused')
    expect(scheduleStatus({ ...DAILY, lastStatus: 'error' })).toBe('failing')
    expect(scheduleStatus(DAILY)).toBe('active')
  })
})

describe('describeRow', () => {
  it('describes the cadence and says why a schedule needs a look', () => {
    expect(describeRow(DAILY)).toBe('Daily at 09:00')
    expect(describeRow({ ...DAILY, paused: true })).toBe('Paused · Daily at 09:00')
    expect(describeRow({ ...DAILY, lastStatus: 'error' })).toBe('Last run failed · Daily at 09:00')
    expect(describeRow({ ...DAILY, running: true })).toBe('Running now…')
  })
})

describe('runsReloadKey', () => {
  it('changes when the schedule runs again or starts or stops running', () => {
    const idle = { ...DAILY, lastRunAt: '2026-12-02T08:00:00Z', running: false }

    expect(runsReloadKey(idle)).toBe(runsReloadKey({ ...idle }))
    expect(runsReloadKey({ ...idle, running: true })).not.toBe(runsReloadKey(idle))
    expect(runsReloadKey({ ...idle, lastRunAt: '2026-12-03T08:00:00Z' })).not.toBe(runsReloadKey(idle))
  })
})

describe('sharedWithLabel', () => {
  it('says with how many people a query is shared', () => {
    expect(sharedWithLabel(1)).toBe('Shared with 1 person')
    expect(sharedWithLabel(3)).toBe('Shared with 3 people')
  })
})
