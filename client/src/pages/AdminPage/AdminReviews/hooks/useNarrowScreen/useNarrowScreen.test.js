import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useNarrowScreen } from './useNarrowScreen.js'

function stubScreen(matches) {
  const listeners = new Set()
  const query = {
    matches,
    addEventListener: vi.fn((event, listener) => listeners.add(listener)),
    removeEventListener: vi.fn((event, listener) => listeners.delete(listener)),
  }

  vi.spyOn(window, 'matchMedia').mockReturnValue(query)

  return {
    query,
    resize(next) {
      query.matches = next
      listeners.forEach(listener => listener())
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useNarrowScreen', () => {
  it('says whether the screen is as narrow as a phone, and follows it when it changes', () => {
    const screen = stubScreen(false)

    const { result, unmount } = renderHook(() => useNarrowScreen())

    expect(result.current.isNarrowScreen).toBe(false)
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 768px)')

    act(() => screen.resize(true))

    expect(result.current.isNarrowScreen).toBe(true)

    unmount()

    expect(screen.query.removeEventListener).toHaveBeenCalledTimes(1)
    expect(screen.query.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  })
})
