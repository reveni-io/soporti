import { describe, it, expect, vi } from 'vitest'
import { mapWithConcurrency, mapWithLeader } from './concurrency.js'

describe('mapWithConcurrency', () => {
  it('maps every item and keeps the results in the input order', async () => {
    const results = await mapWithConcurrency([30, 10, 20], 2, async delay => {
      await new Promise(resolve => setTimeout(resolve, delay))
      return delay * 2
    })

    expect(results).toEqual([60, 20, 40])
  })

  it('never runs more items at once than the limit', async () => {
    const pending = []
    const mapItem = vi.fn(() => new Promise(resolve => pending.push(resolve)))

    const mapping = mapWithConcurrency([1, 2, 3, 4, 5], 2, mapItem)
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(2))
    pending.splice(0).forEach(resolve => resolve('done'))
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(4))
    pending.splice(0).forEach(resolve => resolve('done'))
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(5))
    pending.splice(0).forEach(resolve => resolve('done'))

    expect(await mapping).toEqual(['done', 'done', 'done', 'done', 'done'])
    expect(mapItem.mock.calls.map(([item]) => item)).toEqual([1, 2, 3, 4, 5])
  })

  it('returns an empty list for no items', async () => {
    expect(await mapWithConcurrency([], 4, async item => item)).toEqual([])
  })

  it('rejects with the first error', async () => {
    const failure = new Error('boom')

    await expect(
      mapWithConcurrency([1, 2], 2, async item => {
        if (item === 2) throw failure
        return item
      })
    ).rejects.toBe(failure)
  })
})

describe('mapWithLeader', () => {
  function deferredItems() {
    const runs = new Map()
    const mapItem = vi.fn((item, onStarted) => {
      return new Promise(resolve => runs.set(item, { onStarted, finish: () => resolve(`${item} done`) }))
    })

    return { runs, mapItem }
  }

  it('runs the first item alone until it says it started, then the rest up to the limit, in input order', async () => {
    const { runs, mapItem } = deferredItems()

    const mapping = mapWithLeader(['a', 'b', 'c', 'd', 'e'], 3, mapItem)
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(1))
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(mapItem).toHaveBeenCalledTimes(1)

    runs.get('a').onStarted()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(3))
    runs.get('a').finish()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(4))
    expect(mapItem.mock.calls.map(([item]) => item)).toEqual(['a', 'b', 'c', 'd'])

    for (const item of ['b', 'c', 'd']) runs.get(item).finish()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(5))
    runs.get('e').finish()

    expect(await mapping).toEqual(['a done', 'b done', 'c done', 'd done', 'e done'])
  })

  it('starts the rest when the first item ends without saying it started', async () => {
    const { runs, mapItem } = deferredItems()

    const mapping = mapWithLeader(['a', 'b', 'c'], 4, mapItem)
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(1))
    runs.get('a').finish()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(3))
    runs.get('b').finish()
    runs.get('c').finish()

    expect(await mapping).toEqual(['a done', 'b done', 'c done'])
  })

  it('gives the other items a start callback that changes nothing', async () => {
    const { runs, mapItem } = deferredItems()

    const mapping = mapWithLeader(['a', 'b', 'c'], 2, mapItem)
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(1))
    runs.get('a').onStarted()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(2))
    runs.get('b').onStarted()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(mapItem).toHaveBeenCalledTimes(2)

    for (const item of ['a', 'b']) runs.get(item).finish()
    await vi.waitFor(() => expect(mapItem).toHaveBeenCalledTimes(3))
    runs.get('c').finish()

    expect(await mapping).toEqual(['a done', 'b done', 'c done'])
  })

  it('returns an empty list for no items', async () => {
    expect(await mapWithLeader([], 4, async item => item)).toEqual([])
  })
})
