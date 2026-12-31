import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePreviewPlayer } from './usePreviewPlayer.js'
import { VIDEO_PREVIEW_MESSAGES, VIDEO_PREVIEW_SOURCE } from '../../../../constants.js'

function postFrom(source, data) {
  const event = new Event('message')

  Object.defineProperties(event, { source: { value: source }, data: { value: data } })
  act(() => window.dispatchEvent(event))
}

describe('usePreviewPlayer', () => {
  it('follows the second and the playing state the preview reports, and only from its own frame', () => {
    const frameWindow = { postMessage: vi.fn() }
    const { result } = renderHook(() => usePreviewPlayer())

    result.current.frameRef.current = { contentWindow: frameWindow }

    postFrom({}, { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.STATE, time: 9, playing: true })
    postFrom(frameWindow, { source: 'other', type: VIDEO_PREVIEW_MESSAGES.STATE, time: 9, playing: true })
    postFrom(frameWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 'late',
      playing: true,
    })

    expect(result.current.time).toBe(0)
    expect(result.current.playing).toBe(false)

    postFrom(frameWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 22.04,
      playing: true,
    })

    expect(result.current.time).toBe(22.04)
    expect(result.current.playing).toBe(true)
  })

  it('asks the preview to seek', () => {
    const frameWindow = { postMessage: vi.fn() }
    const { result } = renderHook(() => usePreviewPlayer())

    result.current.frameRef.current = { contentWindow: frameWindow }
    result.current.seek(14)

    expect(frameWindow.postMessage).toHaveBeenCalledTimes(1)
    expect(frameWindow.postMessage).toHaveBeenCalledWith(
      { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.SEEK, time: 14 },
      '*'
    )
  })

  it('pauses a playing preview and gives the second it stopped on once the preview says so', async () => {
    const frameWindow = { postMessage: vi.fn() }
    const { result } = renderHook(() => usePreviewPlayer())

    result.current.frameRef.current = { contentWindow: frameWindow }
    postFrom(frameWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 21.97,
      playing: true,
    })

    let paused

    act(() => {
      paused = result.current.pause()
    })
    postFrom(frameWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 22.04,
      playing: false,
    })

    expect(await paused).toBe(22.04)
    expect(frameWindow.postMessage).toHaveBeenCalledTimes(1)
    expect(frameWindow.postMessage).toHaveBeenCalledWith(
      { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.PAUSE },
      '*'
    )
  })

  it('gives the second of a preview already paused without asking it anything', async () => {
    const frameWindow = { postMessage: vi.fn() }
    const { result } = renderHook(() => usePreviewPlayer())

    result.current.frameRef.current = { contentWindow: frameWindow }
    postFrom(frameWindow, { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.STATE, time: 4, playing: false })

    expect(await result.current.pause()).toBe(4)
    expect(frameWindow.postMessage).not.toHaveBeenCalled()
  })
})
