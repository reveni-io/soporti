import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useVoicePreview } from './useVoicePreview.js'
import { getVoicePreview } from '../../services/services.js'

function previewOf(voiceId) {
  return getVoicePreview('tok', { provider: 'openai', voiceId })
}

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
    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

    await act(() => result.current.toggle('ash'))
    expect(result.current.playingId).toBe('ash')

    act(() => lastAudio().dispatchEvent(new Event('ended')))

    expect(result.current.playingId).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:voice')
  })

  it('stops the voice that was playing before playing another', async () => {
    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

    await act(() => result.current.toggle('ash'))
    const first = lastAudio()

    await act(() => result.current.toggle('sage'))

    expect(result.current.playingId).toBe('sage')
    expect(window.HTMLMediaElement.prototype.pause.mock.contexts).toEqual([first])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/admin/config/voice/voices/ash/preview?provider=openai',
      '/api/admin/config/voice/voices/sage/preview?provider=openai',
    ])
  })

  it('plays only the latest press when a voice is pressed again before its first sample arrives', async () => {
    const pending = []
    const samples = [new Blob(['ash-1']), new Blob(['sage']), new Blob(['ash-2'])]

    global.fetch = vi.fn(() => new Promise(done => pending.push(done)))

    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

    act(() => {
      result.current.toggle('ash')
    })
    act(() => {
      result.current.toggle('sage')
    })
    act(() => {
      result.current.toggle('ash')
    })
    await act(async () =>
      pending.forEach((done, index) => done({ ...blobResponse(), blob: async () => samples[index] }))
    )

    await waitFor(() => expect(result.current.playingId).toBe('ash'))
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/admin/config/voice/voices/ash/preview?provider=openai',
      '/api/admin/config/voice/voices/sage/preview?provider=openai',
      '/api/admin/config/voice/voices/ash/preview?provider=openai',
    ])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.createObjectURL).toHaveBeenCalledWith(samples[2])
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
    expect(lastAudio().src).toBe('blob:voice')
  })

  it('stops a voice whose sample is still loading when pressed again', async () => {
    let resolve

    global.fetch = vi.fn(() => new Promise(done => (resolve = done)))

    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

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

    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

    await act(() => result.current.toggle('ash'))

    await waitFor(() => expect(result.current.error).toBe('Playback was blocked.'))
    expect(result.current.errorId).toBe('ash')
    expect(result.current.playingId).toBeNull()
  })

  it('starts the next voice when the one it replaces is cut off while starting', async () => {
    const interrupted = Object.assign(new Error('The play() request was interrupted by a call to pause().'), {
      name: 'AbortError',
    })
    let rejectFirst

    window.HTMLMediaElement.prototype.play
      .mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)))
      .mockResolvedValue()

    const { result } = renderHook(() => useVoicePreview({ load: previewOf }))

    await act(() => result.current.toggle('ash'))
    const ashAudio = lastAudio()

    await act(() => result.current.toggle('sage'))
    const sageAudio = lastAudio()

    await act(async () => rejectFirst(interrupted))

    expect(result.current.playingId).toBe('sage')
    expect(result.current.error).toBeNull()
    expect(sageAudio).not.toBe(ashAudio)
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2)
    expect(window.HTMLMediaElement.prototype.play.mock.contexts).toEqual([ashAudio, sageAudio])
    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1)
    expect(window.HTMLMediaElement.prototype.pause.mock.contexts).toEqual([ashAudio])
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const { result } = renderHook(() => useVoicePreview({ load: previewOf, onLogout }))

    await act(() => result.current.toggle('ash'))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })

  it('stops the sound and frees it when the page goes away', async () => {
    const { result, unmount } = renderHook(() => useVoicePreview({ load: previewOf }))

    await act(() => result.current.toggle('ash'))
    const audio = lastAudio()

    unmount()

    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1)
    expect(window.HTMLMediaElement.prototype.pause.mock.contexts).toEqual([audio])
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:voice')
  })
})
