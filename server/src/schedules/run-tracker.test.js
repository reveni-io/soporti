import { describe, it, expect } from 'vitest'
import { countActiveRuns } from '../shutdown/active-runs.js'
import { isScheduleRunning, trackScheduleRun } from './run-tracker.js'

describe('run-tracker', () => {
  it('reports a schedule as running only while its run is in progress', async () => {
    let release
    const finished = trackScheduleRun(4, () => new Promise(resolve => (release = resolve)))

    expect(isScheduleRunning(4)).toBe(true)
    expect(isScheduleRunning(5)).toBe(false)

    release('done')

    expect(await finished).toBe('done')
    expect(isScheduleRunning(4)).toBe(false)
  })

  it('stops reporting a schedule as running when its run fails', async () => {
    await expect(trackScheduleRun(6, async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')

    expect(isScheduleRunning(6)).toBe(false)
  })

  it('counts a schedule run as an active run until it finishes', async () => {
    let release
    const finished = trackScheduleRun(7, () => new Promise(resolve => (release = resolve)))

    expect(countActiveRuns()).toBe(1)

    release()
    await finished

    expect(countActiveRuns()).toBe(0)
  })
})
