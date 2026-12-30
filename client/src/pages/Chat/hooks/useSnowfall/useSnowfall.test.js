import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSnowfall } from './useSnowfall.js'

describe('useSnowfall', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.removeItem('soporti_snowfall')
  })

  it('starts with snow and remembers both choices when reopening the composer', () => {
    const first = renderHook(() => useSnowfall())
    expect(first.result.current.isSnowing).toBe(true)
    act(() => first.result.current.toggleSnowfall())
    first.unmount()

    const second = renderHook(() => useSnowfall())
    expect(second.result.current.isSnowing).toBe(false)
    act(() => second.result.current.toggleSnowfall())
    second.unmount()

    const third = renderHook(() => useSnowfall())
    expect(third.result.current.isSnowing).toBe(true)
  })

  it('still lets the user turn snow off if storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined)
    const { result } = renderHook(() => useSnowfall())

    act(() => result.current.toggleSnowfall())
    expect(result.current.isSnowing).toBe(false)
  })
})
