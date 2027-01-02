import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useServerClock } from './useServerClock.js'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-01T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useServerClock', () => {
  it('moves the local clock by the offset of the server, so a browser clock that is off does not matter', () => {
    const { result } = renderHook(() => useServerClock(-90_000, { isLive: false }))

    expect(result.current.now).toEqual(new Date('2027-01-01T11:58:30Z'))
  })

  it('ticks every second while something runs, and every half minute otherwise', () => {
    const { result, rerender } = renderHook(({ isLive }) => useServerClock(0, { isLive }), {
      initialProps: { isLive: true },
    })

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(result.current.now).toEqual(new Date('2027-01-01T12:00:03Z'))

    rerender({ isLive: false })

    act(() => {
      vi.advanceTimersByTime(29_000)
    })

    expect(result.current.now).toEqual(new Date('2027-01-01T12:00:03Z'))

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(result.current.now).toEqual(new Date('2027-01-01T12:00:33Z'))
  })
})
