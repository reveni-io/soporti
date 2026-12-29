import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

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
    await Promise.all(Array.from({ length: 50 }, () => quota.reserveGmailUnits(7, { units: 120 })))

    const next = track(quota.reserveGmailUnits(7, { units: 120 }))
    await vi.advanceTimersByTimeAsync(0)

    expect(next.granted).toBe(false)
  })

  it('holds a call until the units spent a minute earlier come back', async () => {
    await quota.reserveGmailUnits(7, { units: 6_000 })
    await vi.advanceTimersByTimeAsync(10_000)

    const read = track(quota.reserveGmailUnits(7, { units: 120 }))
    await vi.advanceTimersByTimeAsync(49_999)
    expect(read.granted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)

    expect(read.granted).toBe(true)
  })

  it('keeps a quarter of the minute for urgent calls while routines read in bulk', async () => {
    await quota.reserveGmailUnits(7, { units: 4_500, isBulk: true })

    const bulk = track(quota.reserveGmailUnits(7, { units: 5, isBulk: true }))
    const urgent = track(quota.reserveGmailUnits(7, { units: 1_500 }))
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

    const first = track(quota.reserveGmailUnits(7, { units: 120 }), 'first', order)
    const second = track(quota.reserveGmailUnits(7, { units: 50 }), 'second', order)
    await vi.advanceTimersByTimeAsync(58_999)
    expect({ first: first.granted, second: second.granted }).toEqual({ first: false, second: false })
    await vi.advanceTimersByTimeAsync(1)

    expect(order).toEqual(['first', 'second'])
  })

  it('never leaves an urgent call behind bulk reads that wait', async () => {
    await quota.reserveGmailUnits(7, { units: 4_500, isBulk: true })

    const bulk = track(quota.reserveGmailUnits(7, { units: 120, isBulk: true }))
    const urgent = track(quota.reserveGmailUnits(7, { units: 120 }))
    await vi.advanceTimersByTimeAsync(0)

    expect({ bulk: bulk.granted, urgent: urgent.granted }).toEqual({ bulk: false, urgent: true })
  })

  it('serves the urgent calls that wait before the bulk reads that came earlier', async () => {
    const order = []
    await quota.reserveGmailUnits(7, { units: 6_000 })

    track(quota.reserveGmailUnits(7, { units: 120, isBulk: true }), 'bulk', order)
    await vi.advanceTimersByTimeAsync(1_000)
    track(quota.reserveGmailUnits(7, { units: 120 }), 'urgent', order)
    await vi.advanceTimersByTimeAsync(59_000)

    expect(order).toEqual(['urgent', 'bulk'])
  })

  it('lets a routine read 200 full threads in one run, never spending more than its share in a minute', async () => {
    const grantedAt = []
    const reads = Array.from({ length: 200 }, () => {
      return quota.reserveGmailUnits(7, { units: 120, isBulk: true }).then(() => grantedAt.push(Date.now()))
    })

    await vi.advanceTimersByTimeAsync(5 * 60_000)
    await Promise.all(reads)

    const readsInBusiestMinute = Math.max(
      ...grantedAt.map(start => grantedAt.filter(at => at >= start && at < start + 60_000).length)
    )
    expect(grantedAt).toHaveLength(200)
    expect(readsInBusiestMinute * 120).toBeLessThanOrEqual(4_500)
  })

  it('counts the units of each mailbox apart', async () => {
    await quota.reserveGmailUnits(7, { units: 6_000 })

    const otherMailbox = track(quota.reserveGmailUnits(8, { units: 120 }))
    await vi.advanceTimersByTimeAsync(0)

    expect(otherMailbox.granted).toBe(true)
  })

  it('forgets a mailbox once its last minute is over', async () => {
    await quota.reserveGmailUnits(7, { units: 6_000 })
    const waiting = track(quota.reserveGmailUnits(7, { units: 120 }))
    expect(quota._countTrackedMailboxesForTests()).toBe(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(waiting.granted).toBe(true)
    expect(quota._countTrackedMailboxesForTests()).toBe(1)
    await vi.advanceTimersByTimeAsync(60_000)

    expect(quota._countTrackedMailboxesForTests()).toBe(0)
  })
})
