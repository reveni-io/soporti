import { describe, it, expect } from 'vitest'
import { estimateQueueMinutes, isComposing, isExporting, subtitlesFileName, videoFileName } from './version-state.js'

describe('version-state', () => {
  it.each([
    [{ status: 'queued', export: { status: null } }, true, false],
    [{ status: 'running', export: { status: null } }, true, false],
    [{ status: 'ready', export: { status: null } }, false, false],
    [{ status: 'ready', export: { status: 'queued' } }, false, true],
    [{ status: 'ready', export: { status: 'running' } }, false, true],
    [{ status: 'ready', export: { status: 'failed' } }, false, false],
    [{ status: 'failed', export: { status: null } }, false, false],
  ])(
    'classifies %o as composing %s and exporting %s, like the rules of the server',
    (version, composing, exporting) => {
      expect(isComposing(version)).toBe(composing)
      expect(isExporting(version)).toBe(exporting)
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

  it('names the subtitles the same way as the video', () => {
    expect(subtitlesFileName('Email templates!', 2)).toBe('email-templates-v2.srt')
    expect(subtitlesFileName('***', 3)).toBe('video-v3.srt')
  })
})
