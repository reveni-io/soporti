import { describe, it, expect } from 'vitest'
import { isScheduleRunning, trackScheduleRun, withRunning } from './run-tracker.js'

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
})

describe('withRunning', () => {
  it('adds whether the schedule is running to a copy of it', async () => {
    const schedule = { id: 12, title: 'Digest' }
    let release
    const finished = trackScheduleRun(12, () => new Promise(resolve => (release = resolve)))

    expect(withRunning(schedule)).toEqual({ id: 12, title: 'Digest', running: true })

    release()
    await finished

    expect(withRunning(schedule)).toEqual({ id: 12, title: 'Digest', running: false })
    expect(schedule).toEqual({ id: 12, title: 'Digest' })
  })
})
