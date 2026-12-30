import { describe, it, expect } from 'vitest'
import { estimateQueueMinutes, isComposing, isRendering, videoFileName } from './version-state.js'

describe('version-state', () => {
  it.each([
    [{ status: 'queued', phase: null, previewReady: false }, true, false],
    [{ status: 'queued', phase: null, previewReady: true }, true, false],
    [{ status: 'running', phase: 'preparing', previewReady: false }, true, false],
    [{ status: 'running', phase: 'composing', previewReady: false }, true, false],
    [{ status: 'running', phase: 'composing', previewReady: true }, false, true],
    [{ status: 'running', phase: 'music', previewReady: true }, false, true],
    [{ status: 'running', phase: 'rendering', previewReady: true }, false, true],
    [{ status: 'running', phase: 'finalizing', previewReady: true }, false, true],
    [{ status: 'ready', phase: null, previewReady: true }, false, false],
    [{ status: 'failed', phase: null, previewReady: false }, false, false],
  ])(
    'classifies %o as composing %s and rendering %s, like the change-request rule of the server',
    (version, composing, rendering) => {
      expect(isComposing(version)).toBe(composing)
      expect(isRendering(version)).toBe(rendering)
    }
  )

  it('estimates the wait from the place in the queue', () => {
    expect(estimateQueueMinutes(1)).toBe(15)
    expect(estimateQueueMinutes(3)).toBe(45)
  })

  it('names the downloaded file after the title and the version', () => {
    expect(videoFileName('Email templates!', 2)).toBe('email-templates-v2.mp4')
    expect(videoFileName('¿Qué?', 1)).toBe('qu-v1.mp4')
    expect(videoFileName('***', 3)).toBe('video-v3.mp4')
  })
})
