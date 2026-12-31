import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStartKind } from './useStartKind.js'
import { VIDEO_START_KINDS } from '../../../../constants.js'

describe('useStartKind', () => {
  it('starts from a sentence', () => {
    const { result } = renderHook(() => useStartKind({ sourceKind: null, isStoryAvailable: true }))

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.SENTENCE)
  })

  it('keeps the kind the person picks', () => {
    const { result } = renderHook(() => useStartKind({ sourceKind: null, isStoryAvailable: true }))

    act(() => result.current.selectStartKind(VIDEO_START_KINDS.STORY))

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.STORY)
  })

  it('presses the kind of a card when one arrives, over the one picked, and keeps it once the card goes', () => {
    const { result, rerender } = renderHook(props => useStartKind(props), {
      initialProps: { sourceKind: null, isStoryAvailable: true },
    })

    act(() => result.current.selectStartKind(VIDEO_START_KINDS.STORY))
    rerender({ sourceKind: VIDEO_START_KINDS.PULL_REQUEST, isStoryAvailable: true })

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.PULL_REQUEST)

    rerender({ sourceKind: null, isStoryAvailable: true })

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.PULL_REQUEST)
  })

  it('goes back to the sentence when a story card goes and no task tool is listed', () => {
    const { result, rerender } = renderHook(props => useStartKind(props), {
      initialProps: { sourceKind: VIDEO_START_KINDS.STORY, isStoryAvailable: false },
    })

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.STORY)

    rerender({ sourceKind: null, isStoryAvailable: false })

    expect(result.current.startKind).toBe(VIDEO_START_KINDS.SENTENCE)
  })
})
