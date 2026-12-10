import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSavedNotice } from './useSavedNotice.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('useSavedNotice', () => {
  it('shows the notice and hides it by itself after three seconds', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useSavedNotice())
    expect(result.current.isVisible).toBe(false)

    act(() => result.current.show())
    expect(result.current.isVisible).toBe(true)

    act(() => vi.advanceTimersByTime(2_900))
    expect(result.current.isVisible).toBe(true)

    act(() => vi.advanceTimersByTime(200))
    expect(result.current.isVisible).toBe(false)
  })
})
