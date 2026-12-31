import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePreviewPlayer } from './usePreviewPlayer.js'
import { VIDEO_PREVIEW_SOURCE } from '../../../../constants.js'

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

    postFrom({}, { source: VIDEO_PREVIEW_SOURCE, type: 'state', time: 9, playing: true })
    postFrom(frameWindow, { source: 'other', type: 'state', time: 9, playing: true })
    postFrom(frameWindow, { source: VIDEO_PREVIEW_SOURCE, type: 'state', time: 'late', playing: true })
    expect(result.current.time).toBe(0)
    expect(result.current.playing).toBe(false)

    postFrom(frameWindow, { source: VIDEO_PREVIEW_SOURCE, type: 'state', time: 22.04, playing: true })
    expect(result.current.time).toBe(22.04)
    expect(result.current.playing).toBe(true)
  })

  it('asks the preview to seek and to pause', () => {
    const frameWindow = { postMessage: vi.fn() }
    const { result } = renderHook(() => usePreviewPlayer())

    result.current.frameRef.current = { contentWindow: frameWindow }

    result.current.seek(14)
    result.current.pause()

    expect(frameWindow.postMessage).toHaveBeenCalledTimes(2)
    expect(frameWindow.postMessage).toHaveBeenNthCalledWith(
      1,
      { source: VIDEO_PREVIEW_SOURCE, type: 'seek', time: 14 },
      '*'
    )
    expect(frameWindow.postMessage).toHaveBeenNthCalledWith(2, { source: VIDEO_PREVIEW_SOURCE, type: 'pause' }, '*')
  })
})
