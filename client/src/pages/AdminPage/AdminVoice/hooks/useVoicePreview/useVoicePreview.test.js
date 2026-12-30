import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useVoicePreview } from './useVoicePreview.js'

function blobResponse() {
  return { ok: true, status: 200, blob: async () => new Blob(['wav']) }
}

function lastAudio() {
  return window.HTMLMediaElement.prototype.play.mock.contexts.at(-1)
}

beforeEach(() => {
  vi.restoreAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:voice')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  global.fetch = vi.fn().mockResolvedValue(blobResponse())
})

afterEach(() => {
  delete URL.createObjectURL
  delete URL.revokeObjectURL
})

describe('useVoicePreview', () => {
  it('plays a voice until its sample ends', async () => {
    const { result } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'openai' }))

    await act(() => result.current.toggle('ash'))
    expect(result.current.playingId).toBe('ash')

    act(() => lastAudio().dispatchEvent(new Event('ended')))

    expect(result.current.playingId).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:voice')
  })

  it('stops the voice that was playing before playing another', async () => {
    const { result } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'openai' }))

    await act(() => result.current.toggle('ash'))
    const first = lastAudio()
    await act(() => result.current.toggle('sage'))

    expect(result.current.playingId).toBe('sage')
    expect(window.HTMLMediaElement.prototype.pause.mock.contexts).toEqual([first])
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('stops a voice whose sample is still loading when pressed again', async () => {
    let resolve
    global.fetch = vi.fn(() => new Promise(done => (resolve = done)))
    const { result } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'cartesia' }))

    act(() => {
      result.current.toggle('voice-clara')
    })
    expect(result.current.loadingId).toBe('voice-clara')
    act(() => {
      result.current.toggle('voice-clara')
    })
    await act(async () => resolve(blobResponse()))

    expect(result.current.loadingId).toBeNull()
    expect(result.current.playingId).toBeNull()
    expect(window.HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
  })

  it('says why the browser refused to play', async () => {
    window.HTMLMediaElement.prototype.play.mockRejectedValue(new Error('Playback was blocked.'))
    const { result } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'openai' }))

    await act(() => result.current.toggle('ash'))

    await waitFor(() => expect(result.current.error).toBe('Playback was blocked.'))
    expect(result.current.playingId).toBeNull()
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })
    const { result } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'openai', onLogout }))

    await act(() => result.current.toggle('ash'))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })

  it('stops the sound and frees it when the page goes away', async () => {
    const { result, unmount } = renderHook(() => useVoicePreview({ token: 'tok', provider: 'openai' }))

    await act(() => result.current.toggle('ash'))
    unmount()

    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:voice')
  })
})
