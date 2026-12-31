import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStudioStep } from './useStudioStep.js'
import { VIDEO_STEPS } from '../../../../constants.js'

describe('useStudioStep', () => {
  it('stays on the storyboard until the video is in production, whatever was chosen', () => {
    const { result } = renderHook(() => useStudioStep({ stage: 'storyboard' }))

    act(() => result.current.selectStep(VIDEO_STEPS.VIDEO))

    expect(result.current.step).toBe(VIDEO_STEPS.STORYBOARD)
  })

  it('opens on the video in production and goes back to the storyboard when chosen', () => {
    const { result } = renderHook(() => useStudioStep({ stage: 'production' }))

    expect(result.current.step).toBe(VIDEO_STEPS.VIDEO)

    act(() => result.current.selectStep(VIDEO_STEPS.STORYBOARD))

    expect(result.current.step).toBe(VIDEO_STEPS.STORYBOARD)

    act(() => result.current.resetStep())

    expect(result.current.step).toBe(VIDEO_STEPS.VIDEO)
  })

  it('opens a video in production on the step it is asked to open', () => {
    const { result } = renderHook(() => useStudioStep({ stage: 'production' }, VIDEO_STEPS.STORYBOARD))

    expect(result.current.step).toBe(VIDEO_STEPS.STORYBOARD)

    act(() => result.current.resetStep())

    expect(result.current.step).toBe(VIDEO_STEPS.VIDEO)
  })

  it('shows the storyboard while the video is still loading', () => {
    const { result } = renderHook(() => useStudioStep(null))

    expect(result.current.step).toBe(VIDEO_STEPS.STORYBOARD)
  })
})
