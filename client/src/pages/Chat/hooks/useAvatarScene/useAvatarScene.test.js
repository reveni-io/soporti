import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const createAvatarScene = vi.fn()
vi.mock('../../VoiceMode/VoiceAvatar/avatar-scene.js', () => ({ createAvatarScene }))

const { AVATAR_STATUS, useAvatarScene } = await import('./useAvatarScene.js')

let frames = []
let observed = []

function fakeScene() {
  return { update: vi.fn(), render: vi.fn(), resize: vi.fn(), dispose: vi.fn() }
}

beforeEach(() => {
  frames = []
  observed = []
  createAvatarScene.mockReset()
  vi.stubGlobal('requestAnimationFrame', callback => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback) {
        this.callback = callback
        this.disconnect = vi.fn()
        observed.push(this)
      }
      observe() {}
    }
  )
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['glTF']) })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function render(options = {}) {
  const canvasRef = { current: document.createElement('canvas') }
  const props = {
    token: 'token',
    onLogout: vi.fn(),
    version: 'abc',
    readSpeech: () => ({ level: 0.4, low: 0.3, mid: 0.2, high: 0.1 }),
    isThinking: false,
    ...options,
  }

  return { ...renderHook(() => useAvatarScene(canvasRef, props)), canvasRef, props }
}

describe('useAvatarScene', () => {
  it('downloads the avatar, builds the scene and animates it with the speech', async () => {
    const scene = fakeScene()
    createAvatarScene.mockResolvedValue(scene)

    const { result, canvasRef } = render()

    await waitFor(() => expect(result.current).toBe(AVATAR_STATUS.READY))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/voice/avatar')
    expect(global.fetch.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer token' })
    expect(createAvatarScene).toHaveBeenCalledWith(canvasRef.current, expect.any(ArrayBuffer))

    frames.shift()(performance.now() + 50)
    expect(scene.update).toHaveBeenCalledTimes(1)
    expect(scene.update.mock.calls[0][0].weights.jawOpen).toBeGreaterThan(0)
    expect(scene.render).toHaveBeenCalledTimes(1)

    observed[0].callback([{ contentRect: { width: 320, height: 320 } }])
    expect(scene.resize).toHaveBeenCalledWith(320, 320)
  })

  it('ignores a resize to zero', async () => {
    const scene = fakeScene()
    createAvatarScene.mockResolvedValue(scene)

    const { result } = render()
    await waitFor(() => expect(result.current).toBe(AVATAR_STATUS.READY))
    observed[0].callback([{ contentRect: { width: 0, height: 0 } }])

    expect(scene.resize).not.toHaveBeenCalled()
  })

  it('reports a failure so voice mode can fall back to the orb', async () => {
    createAvatarScene.mockRejectedValue(new Error('WebGL is not supported'))

    const { result } = render()

    await waitFor(() => expect(result.current).toBe(AVATAR_STATUS.FAILED))
  })

  it('logs out when the session expired', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const { props } = render()

    await waitFor(() => expect(props.onLogout).toHaveBeenCalledTimes(1))
    expect(createAvatarScene).not.toHaveBeenCalled()
  })

  it('releases the scene when unmounted', async () => {
    const scene = fakeScene()
    createAvatarScene.mockResolvedValue(scene)

    const { result, unmount } = render()
    await waitFor(() => expect(result.current).toBe(AVATAR_STATUS.READY))
    unmount()

    expect(scene.dispose).toHaveBeenCalledTimes(1)
    expect(observed[0].disconnect).toHaveBeenCalledTimes(1)
  })

  it('disposes a scene that finished loading after the unmount', async () => {
    const scene = fakeScene()
    let resolveScene
    createAvatarScene.mockReturnValue(new Promise(resolve => (resolveScene = resolve)))

    const { unmount } = render()
    await waitFor(() => expect(createAvatarScene).toHaveBeenCalledTimes(1))
    unmount()
    resolveScene(scene)

    await waitFor(() => expect(scene.dispose).toHaveBeenCalledTimes(1))
  })

  it('waits for an avatar version before loading anything', () => {
    const { result } = render({ version: null })

    expect(result.current).toBe(AVATAR_STATUS.LOADING)
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
