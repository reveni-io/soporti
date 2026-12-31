import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useVersionSelection } from './useVersionSelection.js'

const FIRST = { version: 1, status: 'ready' }
const SECOND = { version: 2, status: 'ready' }
const THIRD = { version: 3, status: 'queued' }

describe('useVersionSelection', () => {
  it('selects nothing before the first version', () => {
    const { result } = renderHook(() => useVersionSelection(undefined))

    expect(result.current.version).toBeNull()
    expect(result.current.latest).toBeNull()
  })

  it('selects the latest version until another one is picked', () => {
    const { result } = renderHook(() => useVersionSelection([SECOND, FIRST]))

    expect(result.current.version).toBe(SECOND)

    act(() => result.current.select(1))

    expect(result.current.version).toBe(FIRST)
    expect(result.current.latest).toBe(SECOND)
  })

  it('goes back to the latest version when a new one is created', () => {
    const { result, rerender } = renderHook(({ versions }) => useVersionSelection(versions), {
      initialProps: { versions: [SECOND, FIRST] },
    })

    act(() => result.current.select(1))
    rerender({ versions: [THIRD, SECOND, FIRST] })

    expect(result.current.version).toBe(THIRD)
  })

  it('keeps the picked version while the same versions refresh', () => {
    const { result, rerender } = renderHook(({ versions }) => useVersionSelection(versions), {
      initialProps: { versions: [SECOND, FIRST] },
    })

    act(() => result.current.select(1))

    const refreshed = { ...FIRST, hasVideo: true }

    rerender({ versions: [SECOND, refreshed] })

    expect(result.current.version).toBe(refreshed)
  })
})
