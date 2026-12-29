import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const QUOTA_UNITS_PER_MINUTE = 6_000
const BULK_QUOTA_UNITS = 4_500
const FULL_THREAD_UNITS = 120
const SEND_UNITS = 100
const MINUTE_MS = 60_000
const STOPPED_REASON = 'The user stopped this chat.'

let quota

function track(reservation, name, order = []) {
  const state = { granted: false }
  reservation.then(() => {
    state.granted = true
    order.push(name)
  })

  return state
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  quota = await import('./quota.js')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('reserveGmailUnits', () => {
  it('lets calls through at once while the minute of the mailbox has units left', async () => {
    const threadsPerMinute = QUOTA_UNITS_PER_MINUTE / FULL_THREAD_UNITS
    await Promise.all(
      Array.from({ length: threadsPerMinute }, () => quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }))
    )

    const next = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }))
    await vi.advanceTimersByTimeAsync(0)

    expect(next.granted).toBe(false)
  })

  it('holds a call until the units spent a minute earlier come back', async () => {
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE })
    await vi.advanceTimersByTimeAsync(10_000)

    const read = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }))
    await vi.advanceTimersByTimeAsync(MINUTE_MS - 10_001)

    expect(read.granted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)

    expect(read.granted).toBe(true)
  })

  it('keeps a quarter of the minute for urgent calls while routines read in bulk', async () => {
    await quota.reserveGmailUnits(7, { units: BULK_QUOTA_UNITS, isBulk: true })

    const bulk = track(quota.reserveGmailUnits(7, { units: 5, isBulk: true }))
    const urgent = track(quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE - BULK_QUOTA_UNITS }))
    const overQuota = track(quota.reserveGmailUnits(7, { units: 1 }))
    await vi.advanceTimersByTimeAsync(0)

    expect({ bulk: bulk.granted, urgent: urgent.granted, overQuota: overQuota.granted }).toEqual({
      bulk: false,
      urgent: true,
      overQuota: false,
    })
  })

  it('lets the calls that wait go in the order they came, even when a later one would fit first', async () => {
    const order = []
    await quota.reserveGmailUnits(7, { units: 5_000 })
    await vi.advanceTimersByTimeAsync(1_000)
    await quota.reserveGmailUnits(7, { units: 900 })

    const first = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }), 'first', order)
    const second = track(quota.reserveGmailUnits(7, { units: 50 }), 'second', order)
    await vi.advanceTimersByTimeAsync(MINUTE_MS - 1_001)

    expect({ first: first.granted, second: second.granted }).toEqual({ first: false, second: false })

    await vi.advanceTimersByTimeAsync(1)

    expect(order).toEqual(['first', 'second'])
  })

  it('never leaves an urgent call behind bulk reads that wait', async () => {
    await quota.reserveGmailUnits(7, { units: BULK_QUOTA_UNITS, isBulk: true })

    const bulk = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS, isBulk: true }))
    const urgent = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }))
    await vi.advanceTimersByTimeAsync(0)

    expect({ bulk: bulk.granted, urgent: urgent.granted }).toEqual({ bulk: false, urgent: true })
  })

  it('serves the urgent calls that wait before the bulk reads that came earlier', async () => {
    const order = []
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE })

    track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS, isBulk: true }), 'bulk', order)
    await vi.advanceTimersByTimeAsync(1_000)
    track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }), 'urgent', order)
    await vi.advanceTimersByTimeAsync(MINUTE_MS - 1_000)

    expect(order).toEqual(['urgent', 'bulk'])
  })

  it('lets a routine read 200 full threads in one run, never spending more than its share in a minute', async () => {
    const grantedAt = []
    const reads = Array.from({ length: 200 }, () => {
      return quota
        .reserveGmailUnits(7, { units: FULL_THREAD_UNITS, isBulk: true })
        .then(() => grantedAt.push(Date.now()))
    })

    await vi.advanceTimersByTimeAsync(5 * MINUTE_MS)
    await Promise.all(reads)

    const readsInBusiestMinute = Math.max(
      ...grantedAt.map(start => grantedAt.filter(at => at >= start && at < start + MINUTE_MS).length)
    )
    expect(grantedAt).toHaveLength(200)
    expect(readsInBusiestMinute * FULL_THREAD_UNITS).toBeLessThanOrEqual(BULK_QUOTA_UNITS)
  })

  it('drops a call that waits when its chat is stopped and lets the next one take its place', async () => {
    const chat = new AbortController()
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE - SEND_UNITS })

    const send = quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS, signal: chat.signal })
    const next = track(quota.reserveGmailUnits(7, { units: SEND_UNITS }))
    await vi.advanceTimersByTimeAsync(0)

    expect(next.granted).toBe(false)

    chat.abort(new Error(STOPPED_REASON))

    await expect(send).rejects.toThrow(STOPPED_REASON)
    await vi.advanceTimersByTimeAsync(0)
    expect(next.granted).toBe(true)
  })

  it('refuses at once a call that would wait for a chat already stopped', async () => {
    const chat = new AbortController()
    chat.abort(new Error(STOPPED_REASON))
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE })

    await expect(quota.reserveGmailUnits(7, { units: SEND_UNITS, signal: chat.signal })).rejects.toThrow(STOPPED_REASON)
  })

  it('lets a call of a stopped chat through when its mailbox has room, since it does not wait', async () => {
    const chat = new AbortController()
    chat.abort(new Error(STOPPED_REASON))

    await expect(quota.reserveGmailUnits(7, { units: SEND_UNITS, signal: chat.signal })).resolves.toBeUndefined()
  })

  it('counts the units of each mailbox apart', async () => {
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE })

    const otherMailbox = track(quota.reserveGmailUnits(8, { units: FULL_THREAD_UNITS }))
    await vi.advanceTimersByTimeAsync(0)

    expect(otherMailbox.granted).toBe(true)
  })

  it('forgets a mailbox once its last minute is over', async () => {
    await quota.reserveGmailUnits(7, { units: QUOTA_UNITS_PER_MINUTE })
    const waiting = track(quota.reserveGmailUnits(7, { units: FULL_THREAD_UNITS }))

    expect(quota._countTrackedMailboxesForTests()).toBe(1)

    await vi.advanceTimersByTimeAsync(MINUTE_MS)

    expect(waiting.granted).toBe(true)
    expect(quota._countTrackedMailboxesForTests()).toBe(1)

    await vi.advanceTimersByTimeAsync(MINUTE_MS)

    expect(quota._countTrackedMailboxesForTests()).toBe(0)
  })
})
