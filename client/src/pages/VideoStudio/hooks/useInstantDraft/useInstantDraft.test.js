import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useInstantDraft } from './useInstantDraft.js'

describe('useInstantDraft', () => {
  it('keeps each instant once, in order of version and second', () => {
    const { result } = renderHook(() => useInstantDraft())

    act(() => result.current.add({ version: 1, second: 9, scene: null }))
    act(() => result.current.add({ version: 1, second: 3, scene: null }))
    act(() => result.current.add({ version: 1, second: 9, scene: null }))

    expect(result.current.instants).toEqual([
      { version: 1, second: 3, scene: null },
      { version: 1, second: 9, scene: null },
    ])
  })

  it('takes at most five instants and says when it is full', () => {
    const { result } = renderHook(() => useInstantDraft())

    for (const second of [1, 2, 3, 4, 5, 6]) act(() => result.current.add({ version: 1, second, scene: null }))

    expect(result.current.instants.map(instant => instant.second)).toEqual([1, 2, 3, 4, 5])
    expect(result.current.isFull).toBe(true)
  })

  it('removes one instant, and drops only the ones sent so a later one stays', () => {
    const { result } = renderHook(() => useInstantDraft())

    for (const second of [1, 2, 3]) act(() => result.current.add({ version: 1, second, scene: null }))
    act(() => result.current.remove({ version: 1, second: 2 }))
    const sent = result.current.instants
    act(() => result.current.add({ version: 1, second: 8, scene: null }))
    act(() => result.current.discard(sent))

    expect(result.current.instants).toEqual([{ version: 1, second: 8, scene: null }])
    expect(result.current.isFull).toBe(false)
  })
})
