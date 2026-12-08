import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useParticleOrb } from './useParticleOrb.js'

const POINT_COUNT = 1700

let ctx
let frames
let resizeCallbacks
let visibilityCallbacks
let disconnects

function createFakeContext() {
  return {
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  }
}

function runFrames(count) {
  for (let i = 0; i < count; i++) frames.shift()?.(performance.now() + 16 * (i + 1))
}

function canvasRef() {
  return { current: document.createElement('canvas') }
}

beforeEach(() => {
  ctx = createFakeContext()
  frames = []
  resizeCallbacks = []
  visibilityCallbacks = []
  disconnects = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx)
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(callback => frames.push(callback))
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback) {
        resizeCallbacks.push(callback)
      }
      observe() {}
      disconnect() {
        disconnects('resize')
      }
    }
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback) {
        visibilityCallbacks.push(callback)
      }
      observe() {}
      disconnect() {
        disconnects('visibility')
      }
    }
  )
  vi.stubGlobal('matchMedia', query => ({ matches: false, media: query }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function showOrb(isVisible) {
  act(() => visibilityCallbacks.forEach(callback => callback([{ isIntersecting: isVisible }])))
}

describe('useParticleOrb', () => {
  it('animates while it is on screen and reads the voice level every frame', () => {
    const readLevel = vi.fn(() => 0.8)

    renderHook(() => useParticleOrb(canvasRef(), { isThinking: false, readLevel }))
    showOrb(true)
    runFrames(3)

    expect(readLevel).toHaveBeenCalledTimes(3)
    expect(ctx.drawImage).toHaveBeenCalledTimes(3 * POINT_COUNT)
    expect(frames).toHaveLength(1)
  })

  it('keeps animating without a voice to listen to', () => {
    renderHook(() => useParticleOrb(canvasRef(), {}))
    showOrb(true)
    runFrames(2)

    expect(ctx.drawImage).toHaveBeenCalledTimes(2 * POINT_COUNT)
  })

  it('stops drawing once it scrolls out of view', () => {
    renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 0 }))
    showOrb(true)
    showOrb(false)

    expect(cancelAnimationFrame).toHaveBeenCalled()
    expect(ctx.drawImage).not.toHaveBeenCalled()
  })

  it('redraws at the new size when the element is resized', () => {
    renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 0 }))
    act(() => resizeCallbacks.forEach(callback => callback()))

    expect(ctx.clearRect).toHaveBeenCalledTimes(1)
    expect(ctx.drawImage).toHaveBeenCalledTimes(POINT_COUNT)
  })

  it('shows a still sphere when the person prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', query => ({ matches: true, media: query }))

    renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 1 }))
    showOrb(true)
    act(() => resizeCallbacks.forEach(callback => callback()))

    expect(requestAnimationFrame).not.toHaveBeenCalled()
    expect(ctx.drawImage).toHaveBeenCalledTimes(POINT_COUNT)
  })

  it('starts right away in a browser that cannot tell whether it is on screen', () => {
    vi.stubGlobal('IntersectionObserver', undefined)

    const { unmount } = renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 0 }))
    unmount()

    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
    expect(disconnects).toHaveBeenCalledWith('resize')
    expect(disconnects).not.toHaveBeenCalledWith('visibility')
  })

  it('stops and lets go of its observers when unmounted', () => {
    const { unmount } = renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 0 }))
    showOrb(true)
    unmount()

    expect(cancelAnimationFrame).toHaveBeenCalled()
    expect(disconnects).toHaveBeenCalledWith('resize')
    expect(disconnects).toHaveBeenCalledWith('visibility')
  })

  it('does nothing when the browser cannot draw on a canvas', () => {
    HTMLCanvasElement.prototype.getContext.mockReturnValue(null)

    renderHook(() => useParticleOrb(canvasRef(), { readLevel: () => 0 }))

    expect(resizeCallbacks).toHaveLength(0)
    expect(visibilityCallbacks).toHaveLength(0)
  })
})
