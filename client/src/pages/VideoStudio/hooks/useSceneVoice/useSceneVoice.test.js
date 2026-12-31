import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSceneVoice } from './useSceneVoice.js'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const SCENE_ID = 'a1b2c3d4'

let reloadVideo

function blobResponse() {
  return { ok: true, status: 200, blob: async () => new Blob(['wav']) }
}

beforeEach(() => {
  vi.restoreAllMocks()
  reloadVideo = vi.fn()
  URL.createObjectURL = vi.fn(() => 'blob:scene')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  global.fetch = vi.fn().mockResolvedValue(blobResponse())
})

afterEach(() => {
  delete URL.createObjectURL
  delete URL.revokeObjectURL
})

describe('useSceneVoice', () => {
  it('saves the last change, then reads the voiceover of the scene aloud', async () => {
    const order = []
    const editor = {
      flush: vi.fn(async () => {
        order.push('flush')

        return true
      }),
    }

    global.fetch = vi.fn(async url => {
      order.push(url)

      return blobResponse()
    })

    const { result } = renderHook(() => useSceneVoice({ token: 'tok', videoId: VIDEO_ID, editor, reloadVideo }))

    await act(() => result.current.toggle(SCENE_ID))

    expect(result.current.playingId).toBe(SCENE_ID)
    expect(order).toEqual(['flush', `/api/videos/${VIDEO_ID}/scenes/${SCENE_ID}/voice`])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(reloadVideo).toHaveBeenCalledTimes(1)
    expect(reloadVideo).toHaveBeenCalledWith()
  })

  it('reads nothing aloud while the last change is not saved', async () => {
    const editor = { flush: vi.fn().mockResolvedValue(false) }
    const { result } = renderHook(() => useSceneVoice({ token: 'tok', videoId: VIDEO_ID, editor, reloadVideo }))

    await act(() => result.current.toggle(SCENE_ID))

    expect(result.current.error).toBe('Your last change is not saved yet, so it cannot be read aloud.')
    expect(result.current.playingId).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
    expect(reloadVideo).not.toHaveBeenCalled()
  })

  it('shows why the voice provider could not read it', async () => {
    const editor = { flush: vi.fn().mockResolvedValue(true) }
    const reason = 'The voice provider could not read the voiceover. Try again in a moment.'

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: reason }) })

    const { result } = renderHook(() => useSceneVoice({ token: 'tok', videoId: VIDEO_ID, editor, reloadVideo }))

    await act(() => result.current.toggle(SCENE_ID))

    expect(result.current.error).toBe(reason)
    expect(result.current.errorId).toBe(SCENE_ID)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO_ID}/scenes/${SCENE_ID}/voice`)
    expect(reloadVideo).not.toHaveBeenCalled()
  })

  it('logs out when the session expired', async () => {
    const editor = { flush: vi.fn().mockResolvedValue(true) }
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const { result } = renderHook(() =>
      useSceneVoice({ token: 'tok', videoId: VIDEO_ID, editor, reloadVideo, onLogout })
    )

    await act(() => result.current.toggle(SCENE_ID))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })
})
