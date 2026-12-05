import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useStoryPlayer } from './useStoryPlayer.js'

describe('useStoryPlayer', () => {
  it('waits on the first card until it is started', () => {
    const { result } = renderHook(() => useStoryPlayer(3))

    expect(result.current.index).toBe(0)
    expect(result.current.isRunning).toBe(false)

    act(() => result.current.start())

    expect(result.current.isStarted).toBe(true)
    expect(result.current.isRunning).toBe(true)
  })

  it('moves forward and back, remembering the card it leaves and the direction', () => {
    const { result } = renderHook(() => useStoryPlayer(3))

    act(() => result.current.next())
    expect(result.current).toMatchObject({ index: 1, previousIndex: 0, direction: 'forward', isStarted: true })

    act(() => result.current.prev())
    expect(result.current).toMatchObject({ index: 0, previousIndex: 1, direction: 'backward' })

    act(() => result.current.settle())
    expect(result.current.previousIndex).toBeNull()
  })

  it('replays the first card when going back from it', () => {
    const { result } = renderHook(() => useStoryPlayer(3))
    const firstCycle = result.current.cycle

    act(() => result.current.prev())

    expect(result.current.index).toBe(0)
    expect(result.current.previousIndex).toBeNull()
    expect(result.current.cycle).toBe(firstCycle + 1)
  })

  it('finishes on the last card instead of looping', () => {
    const { result } = renderHook(() => useStoryPlayer(2))

    act(() => result.current.next())
    act(() => result.current.next())

    expect(result.current.index).toBe(1)
    expect(result.current.isFinished).toBe(true)
    expect(result.current.isRunning).toBe(false)
  })

  it('pauses and resumes, and a restart plays again from the first card', () => {
    const { result } = renderHook(() => useStoryPlayer(2))

    act(() => result.current.start())
    act(() => result.current.togglePaused())
    expect(result.current.isPaused).toBe(true)
    expect(result.current.isRunning).toBe(false)

    act(() => result.current.next())
    act(() => result.current.next())
    act(() => result.current.restart())

    expect(result.current).toMatchObject({ index: 0, isPaused: false, isFinished: false, isRunning: true })
  })
})
