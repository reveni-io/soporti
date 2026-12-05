import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRollingNumber } from './useRollingNumber.js'

const originalMatchMedia = window.matchMedia

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
})

afterEach(() => {
  vi.useRealTimers()
  window.matchMedia = originalMatchMedia
})

describe('useRollingNumber', () => {
  it('waits for the delay, then counts up to the value', () => {
    const { result } = renderHook(() => useRollingNumber(1000, { delayMs: 200, durationMs: 1000 }))

    act(() => vi.advanceTimersByTime(150))
    expect(result.current).toBe(0)

    act(() => vi.advanceTimersByTime(400))
    expect(result.current).toBeGreaterThan(0)
    expect(result.current).toBeLessThan(1000)

    act(() => vi.advanceTimersByTime(1000))
    expect(result.current).toBe(1000)
  })

  it('shows the value at once when the user prefers reduced motion', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true })

    const { result } = renderHook(() => useRollingNumber(734))

    expect(result.current).toBe(734)
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
  })
})
