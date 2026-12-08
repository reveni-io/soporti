import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useLevelMeter } from './useLevelMeter.js'

let frames = []

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', callback => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function runFrames(count) {
  for (let i = 0; i < count; i++) frames.shift()?.()
}

describe('useLevelMeter', () => {
  it('eases the level into a CSS variable every frame', () => {
    const element = document.createElement('div')
    const readLevel = vi.fn(() => 1)

    renderHook(() => useLevelMeter({ current: element }, readLevel))
    runFrames(1)
    const first = Number(element.style.getPropertyValue('--voice-level'))
    runFrames(20)

    expect(first).toBeCloseTo(0.25)
    expect(Number(element.style.getPropertyValue('--voice-level'))).toBeGreaterThan(0.95)
  })

  it('stops the loop when unmounted and does nothing without an element', () => {
    const { unmount } = renderHook(() => useLevelMeter({ current: document.createElement('div') }, () => 0))
    unmount()
    renderHook(() => useLevelMeter({ current: null }, () => 0))

    expect(cancelAnimationFrame).toHaveBeenCalledTimes(1)
  })
})
