import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useWrappedPromo } from './useWrappedPromo.js'

beforeEach(() => {
  localStorage.clear()
})

describe('useWrappedPromo', () => {
  it('starts unseen with the banner showing', () => {
    const { result } = renderHook(() => useWrappedPromo(2031))

    expect(result.current.isSeen).toBe(false)
    expect(result.current.isBannerDismissed).toBe(false)
  })

  it('remembers that the edition was played', () => {
    const { result } = renderHook(() => useWrappedPromo(2031))

    act(() => result.current.markSeen())

    expect(result.current.isSeen).toBe(true)
    expect(renderHook(() => useWrappedPromo(2031)).result.current.isSeen).toBe(true)
    expect(localStorage.getItem('soporti_wrapped_seen')).toBe('2031')
  })

  it('promotes a new edition even after the previous one was played', () => {
    localStorage.setItem('soporti_wrapped_seen', '2030')
    localStorage.setItem('soporti_wrapped_banner_dismissed', '2030')

    const { result } = renderHook(() => useWrappedPromo(2031))

    expect(result.current.isSeen).toBe(false)
    expect(result.current.isBannerDismissed).toBe(false)
  })

  it('remembers a dismissed banner without marking the edition as seen', () => {
    const { result } = renderHook(() => useWrappedPromo(2031))

    act(() => result.current.dismissBanner())

    const next = renderHook(() => useWrappedPromo(2031)).result.current
    expect(next.isBannerDismissed).toBe(true)
    expect(next.isSeen).toBe(false)
  })

  it('counts nothing as seen while there is no edition', () => {
    localStorage.setItem('soporti_wrapped_seen', 'null')

    expect(renderHook(() => useWrappedPromo(null)).result.current.isSeen).toBe(false)
  })
})
