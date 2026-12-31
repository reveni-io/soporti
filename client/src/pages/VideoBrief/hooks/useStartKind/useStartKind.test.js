import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStartKind } from './useStartKind.js'

describe('useStartKind', () => {
  it('starts from a sentence', () => {
    const { result } = renderHook(() => useStartKind({ sourceKind: null, isStoryAvailable: true }))

    expect(result.current.startKind).toBe('sentence')
  })

  it('keeps the kind the person picks', () => {
    const { result } = renderHook(() => useStartKind({ sourceKind: null, isStoryAvailable: true }))

    act(() => result.current.selectStartKind('story'))

    expect(result.current.startKind).toBe('story')
  })

  it('presses the kind of a card when one arrives, over the one picked, and keeps it once the card goes', () => {
    const { result, rerender } = renderHook(props => useStartKind(props), {
      initialProps: { sourceKind: null, isStoryAvailable: true },
    })

    act(() => result.current.selectStartKind('story'))
    rerender({ sourceKind: 'pull-request', isStoryAvailable: true })

    expect(result.current.startKind).toBe('pull-request')

    rerender({ sourceKind: null, isStoryAvailable: true })

    expect(result.current.startKind).toBe('pull-request')
  })

  it('goes back to the sentence when a story card goes and no task tool is listed', () => {
    const { result, rerender } = renderHook(props => useStartKind(props), {
      initialProps: { sourceKind: 'story', isStoryAvailable: false },
    })

    expect(result.current.startKind).toBe('story')

    rerender({ sourceKind: null, isStoryAvailable: false })

    expect(result.current.startKind).toBe('sentence')
  })
})
