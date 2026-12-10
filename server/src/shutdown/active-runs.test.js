import { afterEach, describe, expect, it, vi } from 'vitest'
import { countActiveRuns, drainActiveRuns, trackActiveRun, waitForActiveRuns } from './active-runs.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

describe('active runs', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('resolves true at once when nothing is running', async () => {
    expect(await waitForActiveRuns(1000)).toBe(true)
  })

  it('counts a run while it is pending and returns its result', async () => {
    const gate = deferred()
    const result = trackActiveRun(() => gate.promise)

    expect(countActiveRuns()).toBe(1)

    gate.resolve('answer')

    expect(await result).toBe('answer')
    expect(countActiveRuns()).toBe(0)
  })

  it('resolves true when the last run settles', async () => {
    const gate = deferred()
    const result = trackActiveRun(() => gate.promise)
    const waiting = waitForActiveRuns(1000)

    gate.resolve()
    await result

    expect(await waiting).toBe(true)
  })

  it('resolves false after the timeout', async () => {
    vi.useFakeTimers()
    const gate = deferred()
    const result = trackActiveRun(() => gate.promise)
    const waiting = waitForActiveRuns(500)

    await vi.advanceTimersByTimeAsync(500)

    expect(await waiting).toBe(false)

    gate.resolve()
    await result
  })

  it('releases a run whose task rejects and propagates the error', async () => {
    await expect(trackActiveRun(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom')

    expect(countActiveRuns()).toBe(0)
  })

  it('logs and reports the outcome of a drain', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const gate = deferred()
    const result = trackActiveRun(() => gate.promise)
    const draining = drainActiveRuns(20_000)

    gate.resolve()
    await result

    expect(await draining).toBe(true)
    expect(log).toHaveBeenCalledWith('[shutdown] Waiting up to 20s for 1 run(s) in flight.')
    expect(log).toHaveBeenCalledWith('[shutdown] Every run in flight finished.')
  })

  it('reports runs still in flight when the grace runs out', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const gate = deferred()
    const result = trackActiveRun(() => gate.promise)
    const draining = drainActiveRuns(1000)

    await vi.advanceTimersByTimeAsync(1000)

    expect(await draining).toBe(false)
    expect(error).toHaveBeenCalledWith('[shutdown] Exiting with 1 run(s) still in flight.')

    gate.resolve()
    await result
  })

  it('returns true without logging when nothing is in flight', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    expect(await drainActiveRuns(1000)).toBe(true)
    expect(log).not.toHaveBeenCalled()
  })
})
