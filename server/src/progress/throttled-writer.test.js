import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createThrottledWriter } from './throttled-writer.js'

const INTERVAL_MS = 1000
const LONG_WAIT_MS = 5000

describe('createThrottledWriter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T10:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes at once the first time and at most once per interval after that', async () => {
    const write = vi.fn(async () => {})
    const writer = createThrottledWriter(write, { intervalMs: INTERVAL_MS })

    writer.schedule()
    await vi.advanceTimersByTimeAsync(0)
    writer.schedule()
    writer.schedule()
    await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1)

    expect(write).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)

    expect(write).toHaveBeenCalledTimes(2)
  })

  it('never runs two writes at once, even when one takes longer than the interval', async () => {
    let finishFirst
    const write = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (finishFirst = resolve)))
      .mockResolvedValue(undefined)
    const writer = createThrottledWriter(write, { intervalMs: INTERVAL_MS })

    writer.schedule()
    await vi.advanceTimersByTimeAsync(0)
    writer.schedule()
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS)

    expect(write).toHaveBeenCalledTimes(1)

    finishFirst()
    await vi.advanceTimersByTimeAsync(0)

    expect(write).toHaveBeenCalledTimes(2)
  })

  it('flushes the pending write on close and ignores what is scheduled after it', async () => {
    const write = vi.fn(async () => {})
    const writer = createThrottledWriter(write, { intervalMs: INTERVAL_MS })

    writer.schedule()
    await vi.advanceTimersByTimeAsync(0)
    writer.schedule()
    await writer.close()
    writer.schedule()
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS)

    expect(write).toHaveBeenCalledTimes(2)
  })

  it('drops the pending write on cancel and ignores what is scheduled after it', async () => {
    const write = vi.fn(async () => {})
    const writer = createThrottledWriter(write, { intervalMs: INTERVAL_MS })

    writer.schedule()
    await vi.advanceTimersByTimeAsync(0)
    writer.schedule()
    writer.cancel()
    writer.schedule()
    await vi.advanceTimersByTimeAsync(LONG_WAIT_MS)

    expect(write).toHaveBeenCalledTimes(1)
  })
})
