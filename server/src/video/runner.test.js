import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), rm: vi.fn() }))
vi.mock('../config.js', () => ({ default: { video: { sharedSlot: false } } }))
vi.mock('../db/video-versions.js', () => {
  return {
    claimNextVersion: vi.fn(),
    failVersion: vi.fn(),
    getVersionVoiceover: vi.fn(),
    markPreviewReady: vi.fn(),
    markVersionCancelled: vi.fn(),
    materializeVersionFiles: vi.fn(),
    requeueInterruptedVersions: vi.fn(),
    saveVersionProgress: vi.fn(),
  }
})
vi.mock('../db/video-exports.js', () => {
  return {
    claimNextExport: vi.fn(),
    completeExport: vi.fn(),
    failExport: vi.fn(),
    markExportCancelled: vi.fn(),
    requeueInterruptedExports: vi.fn(),
    saveExportProgress: vi.fn(),
  }
})
vi.mock('../db/video-files.js', () => ({ loadVideoAssets: vi.fn(), readProjectFiles: vi.fn() }))
vi.mock('./bundle.js', () => ({ bundleProject: vi.fn() }))
vi.mock('./kit.js', () => ({ loadKit: vi.fn(() => ({ scripts: [], runtime: '' })) }))
vi.mock('./render.js', () => ({ renderVideo: vi.fn() }))
vi.mock('./contact-sheet.js', () => ({ captureFrame: vi.fn() }))
vi.mock('./thumbnail.js', () => ({ encodeThumbnail: vi.fn() }))
vi.mock('./agent.js', () => ({ composeVideo: vi.fn() }))
vi.mock('./keep-ui-pieces.js', () => ({ keepUiPieces: vi.fn() }))
vi.mock('./version-voiceover.js', () => {
  return { loadVersionVoiceover: vi.fn(), prepareVersionVoiceover: vi.fn(), saveVoicePlacements: vi.fn() }
})
vi.mock('./notify.js', () => ({ notifyExportOutcome: vi.fn(), notifyVersionOutcome: vi.fn() }))
vi.mock('./progress.js', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, createProgressReporter: vi.fn() }
})

const { readFile, rm } = await import('node:fs/promises')
const { default: config } = await import('../config.js')
const versions = await import('../db/video-versions.js')
const exportsDb = await import('../db/video-exports.js')
const { loadVideoAssets, readProjectFiles } = await import('../db/video-files.js')
const { bundleProject } = await import('./bundle.js')
const { renderVideo } = await import('./render.js')
const { captureFrame } = await import('./contact-sheet.js')
const { encodeThumbnail } = await import('./thumbnail.js')
const { composeVideo } = await import('./agent.js')
const { keepUiPieces } = await import('./keep-ui-pieces.js')
const { loadVersionVoiceover, prepareVersionVoiceover, saveVoicePlacements } = await import('./version-voiceover.js')
const { notifyExportOutcome, notifyVersionOutcome } = await import('./notify.js')
const { createProgressReporter } = await import('./progress.js')
const { VideoProjectError } = await import('./project-error.js')
const { startVideoRunner, stopVideoRunner, wakeVideoRunner, cancelVideoVersion } = await import('./runner.js')

const MP4 = Buffer.from('mp4-bytes')
const PNG = Buffer.from('png-bytes')
const JPEG = Buffer.from('jpeg-bytes')
const FILES = { 'project.json': '{}' }
const ASSETS = { 'logo.svg': { mimeType: 'image/svg+xml', data: Buffer.from('<svg/>') } }
const WORK_DIR_JOB_RE = /(\d+)-\d+$/
const VOICE_CLIPS = [{ sceneId: 'aaaa1111', pcm: Buffer.alloc(4) }]
const PLACED_VOICES = [{ sceneId: 'aaaa1111', from: 0.4, to: 5 }]
const STORYBOARD = { durationSeconds: 12, scenes: [{ id: 'aaaa1111', title: 'Hook', start: 0, end: 4 }] }
const SCRIPT = [{ sceneId: 'aaaa1111', key: 'k1', text: 'Returns, sorted.', durationMs: 4600 }]
const FITTED = { durationSeconds: 12.6, scenes: [{ id: 'aaaa1111', title: 'Hook', start: 0, end: 4.6 }] }
const LENGTHENED_NOTE = 'The voice took longer than planned, so "Hook" got more time (now 0:13).'

let reporter

function job(overrides = {}) {
  return {
    id: 41,
    videoId: 'video-1',
    version: 2,
    basedOn: 1,
    events: [],
    video: { id: 'video-1', userId: 7, title: 'Reports', brief: {}, storyboard: {} },
    ...overrides,
  }
}

function exportJob(overrides = {}) {
  return { id: 51, videoId: 'video-2', version: 3, video: { id: 'video-2', userId: 7, title: 'Refunds' }, ...overrides }
}

function renderedJobIds() {
  return renderVideo.mock.calls.map(([options]) => Number(WORK_DIR_JOB_RE.exec(options.workDir)[1]))
}

function composedJobIds() {
  return composeVideo.mock.calls.map(([item]) => item.id)
}

function renderResult() {
  return { mp4Path: '/tmp/work/video.mp4', durationMs: 62_000, sizeBytes: MP4.length }
}

function queueVersions(...jobs) {
  versions.claimNextVersion.mockReset()
  for (const item of jobs) versions.claimNextVersion.mockResolvedValueOnce(item)
  versions.claimNextVersion.mockResolvedValue(null)
}

function queueExports(...jobs) {
  exportsDb.claimNextExport.mockReset()
  for (const item of jobs) exportsDb.claimNextExport.mockResolvedValueOnce(item)
  exportsDb.claimNextExport.mockResolvedValue(null)
}

function countOutcomes() {
  return [
    versions.markPreviewReady,
    versions.failVersion,
    versions.markVersionCancelled,
    exportsDb.completeExport,
    exportsDb.failExport,
    exportsDb.markExportCancelled,
  ].reduce((total, mock) => total + mock.mock.calls.length, 0)
}

async function settle(outcomes = 1) {
  await vi.waitFor(() => expect(countOutcomes()).toBeGreaterThanOrEqual(outcomes))
}

function hangUntilAborted() {
  return ({ signal }) => {
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  config.video.sharedSlot = false
  reporter = { update: vi.fn(), step: vi.fn(), event: vi.fn(), close: vi.fn().mockResolvedValue(undefined) }
  createProgressReporter.mockReturnValue(reporter)
  versions.requeueInterruptedVersions.mockResolvedValue(0)
  versions.failVersion.mockResolvedValue(true)
  versions.markPreviewReady.mockResolvedValue(true)
  versions.markVersionCancelled.mockResolvedValue(true)
  exportsDb.requeueInterruptedExports.mockResolvedValue(0)
  exportsDb.completeExport.mockResolvedValue(true)
  exportsDb.failExport.mockResolvedValue(true)
  exportsDb.markExportCancelled.mockResolvedValue(true)
  queueVersions()
  queueExports()
  readProjectFiles.mockResolvedValue(FILES)
  loadVideoAssets.mockResolvedValue(ASSETS)
  bundleProject.mockReturnValue({ html: '<html>bundle</html>', project: {} })
  renderVideo.mockResolvedValue(renderResult())
  captureFrame.mockResolvedValue(PNG)
  encodeThumbnail.mockResolvedValue(JPEG)
  readFile.mockResolvedValue(MP4)
  rm.mockResolvedValue(undefined)
  composeVideo.mockResolvedValue({ summary: 'A tour of one-click sharing.', durationMs: 62_000 })
  keepUiPieces.mockResolvedValue(undefined)
  loadVersionVoiceover.mockResolvedValue([])
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  stopVideoRunner()
})

describe('video runner', () => {
  it('re-queues the versions and the exports a restart interrupted when it starts', async () => {
    versions.requeueInterruptedVersions.mockResolvedValue(2)
    exportsDb.requeueInterruptedExports.mockResolvedValue(1)

    await startVideoRunner()

    expect(versions.requeueInterruptedVersions).toHaveBeenCalledTimes(1)
    expect(exportsDb.requeueInterruptedExports).toHaveBeenCalledTimes(1)
    expect(console.log).toHaveBeenCalledTimes(2)
    expect(console.log).toHaveBeenCalledWith('[videos] Re-queued 2 video version(s) interrupted by the restart.')
    expect(console.log).toHaveBeenCalledWith('[videos] Re-queued 1 MP4 export(s) interrupted by the restart.')
    expect(rm).toHaveBeenCalledWith(expect.stringMatching(/soporti-videos$/), { recursive: true, force: true })
  })

  it('makes a version ready as soon as it is composed, without rendering an MP4, and tells the owner', async () => {
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(versions.materializeVersionFiles).toHaveBeenCalledTimes(1)
    expect(versions.materializeVersionFiles).toHaveBeenCalledWith(expect.objectContaining({ id: 41, basedOn: 1 }))
    expect(composeVideo).toHaveBeenCalledTimes(1)
    expect(composeVideo.mock.calls[0][0].id).toBe(41)
    expect(renderVideo).not.toHaveBeenCalled()
    expect(versions.markPreviewReady).toHaveBeenCalledTimes(1)
    expect(versions.markPreviewReady).toHaveBeenCalledWith(expect.objectContaining({ id: 41 }), {
      summary: 'A tour of one-click sharing.',
      durationMs: 62_000,
      thumbnail: JPEG,
      message: 'Version 2 is ready (1:02).',
      storyboard: {},
    })
    expect(notifyVersionOutcome).toHaveBeenCalledTimes(1)
    expect(notifyVersionOutcome).toHaveBeenCalledWith({
      job: expect.objectContaining({ id: 41 }),
      status: 'ready',
      durationMs: 62_000,
    })
  })

  it('composes a video without a voiceover as before, without reading any script aloud', async () => {
    queueVersions(job({ video: { id: 'video-1', userId: 7, brief: {}, storyboard: STORYBOARD } }))

    await startVideoRunner()
    await settle()

    expect(prepareVersionVoiceover).not.toHaveBeenCalled()
    expect(reporter.update.mock.calls.map(([fields]) => fields.phase).filter(Boolean)).toEqual([
      'preparing',
      'composing',
    ])
    expect(composeVideo).toHaveBeenCalledTimes(1)
    expect(composeVideo.mock.calls[0][0].video.storyboard).toBe(STORYBOARD)
    expect(composeVideo.mock.calls[0][0].voiceover).toBeNull()
    expect(saveVoicePlacements).toHaveBeenCalledTimes(1)
    expect(saveVoicePlacements).toHaveBeenCalledWith(41, { voices: undefined })
  })

  it('reads the script aloud first, then composes on the scenes the voice needed and says what changed', async () => {
    const narrated = job({ video: { id: 'video-1', userId: 7, brief: { voiceover: true }, storyboard: STORYBOARD } })

    prepareVersionVoiceover.mockResolvedValue({ script: SCRIPT, storyboard: FITTED, notes: [LENGTHENED_NOTE] })
    loadVersionVoiceover.mockResolvedValue(VOICE_CLIPS)
    composeVideo.mockResolvedValue({ summary: 'A tour.', durationMs: 62_000, voices: PLACED_VOICES })
    queueVersions(narrated)

    await startVideoRunner()
    await settle()

    expect(reporter.update.mock.calls[0][0]).toEqual({
      phase: 'voice',
      progress: null,
      step: 'Reading the script aloud',
    })
    expect(prepareVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(prepareVersionVoiceover).toHaveBeenCalledWith(narrated, { signal: expect.any(AbortSignal) })
    expect(composeVideo).toHaveBeenCalledTimes(1)
    expect(composeVideo.mock.calls[0][0]).toMatchObject({ id: 41, voiceover: SCRIPT, video: { storyboard: FITTED } })
    expect(saveVoicePlacements).toHaveBeenCalledTimes(1)
    expect(saveVoicePlacements).toHaveBeenCalledWith(41, { voices: PLACED_VOICES })
    expect(loadVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(loadVersionVoiceover).toHaveBeenCalledWith(41, 'video-1')
    expect(bundleProject).toHaveBeenCalledWith(expect.objectContaining({ voiceover: VOICE_CLIPS }))
    expect(versions.markPreviewReady).toHaveBeenCalledTimes(1)
    expect(versions.markPreviewReady).toHaveBeenCalledWith(
      expect.objectContaining({ id: 41 }),
      expect.objectContaining({ message: `Version 2 is ready (1:02). ${LENGTHENED_NOTE}`, storyboard: FITTED })
    )
  })

  it('fails the version before composing when its voiceover cannot be recorded', async () => {
    const reason = 'The voiceover of the scene "Hook" could not be recorded: the voice provider failed'

    prepareVersionVoiceover.mockRejectedValue(new VideoProjectError(reason))
    queueVersions(job({ video: { id: 'video-1', userId: 7, brief: { voiceover: true }, storyboard: STORYBOARD } }))

    await startVideoRunner()
    await settle()

    expect(versions.materializeVersionFiles).not.toHaveBeenCalled()
    expect(composeVideo).not.toHaveBeenCalled()
    expect(versions.failVersion).toHaveBeenCalledTimes(1)
    expect(versions.failVersion).toHaveBeenCalledWith(expect.objectContaining({ id: 41 }), {
      error: reason,
      message: `Version 2 failed: ${reason}`,
    })
  })

  it('draws the thumbnail from one frame of the preview at the same instant as before', async () => {
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith({
      files: FILES,
      assets: ASSETS,
      kit: { scripts: [], runtime: '' },
      mode: 'render',
      voiceover: [],
      subtitles: [],
    })
    expect(captureFrame).toHaveBeenCalledTimes(1)
    expect(captureFrame).toHaveBeenCalledWith({ html: '<html>bundle</html>', t: 21.7, signal: expect.any(AbortSignal) })
    expect(encodeThumbnail).toHaveBeenCalledTimes(1)
    expect(encodeThumbnail).toHaveBeenCalledWith(PNG)
  })

  it.each([
    ['the frame cannot be drawn', () => captureFrame.mockRejectedValue(new Error('The page failed to boot.'))],
    ['the files cannot be read', () => readProjectFiles.mockRejectedValue(new Error('Connection reset.'))],
  ])('still makes the version ready, without a thumbnail, when %s', async (_case, breakThumbnail) => {
    breakThumbnail()
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(versions.markPreviewReady).toHaveBeenCalledTimes(1)
    expect(versions.markPreviewReady).toHaveBeenCalledWith(
      expect.objectContaining({ id: 41 }),
      expect.objectContaining({ thumbnail: null })
    )
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to draw the thumbnail of a video version:',
      41,
      expect.any(Error)
    )
  })

  it('reports the composition phases in order', async () => {
    queueVersions(job())

    await startVideoRunner()
    await settle()

    const phases = reporter.update.mock.calls.map(([fields]) => fields.phase).filter(Boolean)

    expect(phases).toEqual(['preparing', 'composing'])
    expect(createProgressReporter).toHaveBeenCalledTimes(1)
    expect(createProgressReporter).toHaveBeenCalledWith(expect.objectContaining({ id: 41 }), {
      save: versions.saveVersionProgress,
      onCancelRequested: expect.any(Function),
    })
  })

  it('keeps the UI pieces of a version once it is ready, before telling the owner', async () => {
    queueVersions(job())

    await startVideoRunner()
    await settle()
    await vi.waitFor(() => expect(notifyVersionOutcome).toHaveBeenCalledTimes(1))

    expect(keepUiPieces).toHaveBeenCalledTimes(1)
    expect(keepUiPieces).toHaveBeenCalledWith(expect.objectContaining({ id: 41, videoId: 'video-1' }))
    expect(keepUiPieces.mock.invocationCallOrder[0]).toBeGreaterThan(
      versions.markPreviewReady.mock.invocationCallOrder[0]
    )
    expect(keepUiPieces.mock.invocationCallOrder[0]).toBeLessThan(notifyVersionOutcome.mock.invocationCallOrder[0])
  })

  it('keeps no UI pieces of a version that could not be made ready, nor of an export', async () => {
    versions.markPreviewReady.mockResolvedValue(false)
    queueVersions(job())
    queueExports(exportJob())

    await startVideoRunner()
    await settle(2)
    await vi.waitFor(() => expect(notifyExportOutcome).toHaveBeenCalledTimes(1))

    expect(keepUiPieces).not.toHaveBeenCalled()
  })

  it('still makes the version ready and tells the owner when its UI pieces cannot be kept, and logs why', async () => {
    const failure = new Error('db down')
    keepUiPieces.mockRejectedValue(failure)
    queueVersions(job())

    await startVideoRunner()
    await settle()
    await vi.waitFor(() => expect(notifyVersionOutcome).toHaveBeenCalledTimes(1))

    expect(versions.markPreviewReady).toHaveBeenCalledTimes(1)
    expect(versions.markPreviewReady).toHaveBeenCalledWith(
      expect.objectContaining({ id: 41 }),
      expect.objectContaining({ thumbnail: JPEG })
    )
    expect(versions.failVersion).not.toHaveBeenCalled()
    expect(notifyVersionOutcome).toHaveBeenCalledWith({
      job: expect.objectContaining({ id: 41 }),
      status: 'ready',
      durationMs: 62_000,
    })
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith('[videos] Failed to keep the UI pieces of a video version:', 41, failure)
  })

  it('exports the MP4 of a queued export and stores it, with a short notice to the owner', async () => {
    queueExports(exportJob())

    await startVideoRunner()
    await settle()

    expect(composeVideo).not.toHaveBeenCalled()
    expect(renderVideo).toHaveBeenCalledTimes(1)
    expect(renderVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        html: '<html>bundle</html>',
        workDir: expect.stringMatching(/soporti-videos\/51-\d+$/),
      })
    )
    expect(exportsDb.completeExport).toHaveBeenCalledTimes(1)
    expect(exportsDb.completeExport).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), {
      mp4: MP4,
      durationMs: 62_000,
      sizeBytes: MP4.length,
    })
    expect(rm).toHaveBeenCalledTimes(2)
    expect(rm).toHaveBeenNthCalledWith(2, expect.stringMatching(/soporti-videos\/51-\d+$/), {
      recursive: true,
      force: true,
    })
    expect(notifyExportOutcome).toHaveBeenCalledTimes(1)
    expect(notifyExportOutcome).toHaveBeenCalledWith({ job: expect.objectContaining({ id: 51 }), status: 'ready' })
    expect(notifyVersionOutcome).not.toHaveBeenCalled()
  })

  it('exports the MP4 of a version with its voiceover in the bundle, so the file speaks like the preview', async () => {
    loadVersionVoiceover.mockResolvedValue(VOICE_CLIPS)
    queueExports(exportJob())

    await startVideoRunner()
    await settle()

    expect(loadVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(loadVersionVoiceover).toHaveBeenCalledWith(51, 'video-2')
    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith(expect.objectContaining({ mode: 'render', voiceover: VOICE_CLIPS }))
    expect(exportsDb.completeExport).toHaveBeenCalledTimes(1)
    expect(exportsDb.completeExport).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), {
      mp4: MP4,
      durationMs: 62_000,
      sizeBytes: MP4.length,
    })
  })

  it('burns in the subtitles of the voiceover when the export asks for them', async () => {
    versions.getVersionVoiceover.mockResolvedValue([
      { sceneId: 'b2', text: 'Set it up once.', from: 61.25, to: 62.5 },
      { sceneId: 'c3', text: 'Never placed.' },
    ])
    queueExports(exportJob({ subtitles: true }))

    await startVideoRunner()
    await settle()

    expect(versions.getVersionVoiceover).toHaveBeenCalledTimes(1)
    expect(versions.getVersionVoiceover).toHaveBeenCalledWith(51)
    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith(
      expect.objectContaining({ subtitles: [{ text: 'Set it up once.', start: 61.25, end: 62.5 }] })
    )
  })

  it('leaves the subtitles out of an export that does not ask for them', async () => {
    queueExports(exportJob({ subtitles: false }))

    await startVideoRunner()
    await settle()

    expect(versions.getVersionVoiceover).not.toHaveBeenCalled()
    expect(bundleProject).toHaveBeenCalledTimes(1)
    expect(bundleProject).toHaveBeenCalledWith(expect.objectContaining({ subtitles: [] }))
  })

  it('reports the export as one percentage across its phases, with the time left', async () => {
    renderVideo.mockImplementation(async ({ onProgress }) => {
      onProgress({ phase: 'music', done: 1, total: 2, etaSeconds: null })
      onProgress({ phase: 'rendering', done: 30, total: 120, etaSeconds: 45 })
      onProgress({ phase: 'finalizing', done: 2, total: 2, etaSeconds: 0 })
      onProgress({ phase: 'finalizing', done: 0, total: 0, etaSeconds: null })
      return renderResult()
    })
    queueExports(exportJob())

    await startVideoRunner()
    await settle()

    expect(reporter.update.mock.calls.map(([fields]) => fields)).toEqual([
      { progress: 3, etaSeconds: null },
      { progress: 28, etaSeconds: 45 },
      { progress: 100, etaSeconds: 0 },
      { progress: 95, etaSeconds: null },
    ])
    expect(createProgressReporter).toHaveBeenCalledTimes(1)
    expect(createProgressReporter).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), {
      save: exportsDb.saveExportProgress,
      onCancelRequested: expect.any(Function),
    })
  })

  it('fails the export, leaves the version alone and tells the owner', async () => {
    renderVideo.mockRejectedValue(new Error('ffmpeg exited with code 1'))
    queueExports(exportJob())

    await startVideoRunner()
    await settle()

    expect(exportsDb.failExport).toHaveBeenCalledTimes(1)
    expect(exportsDb.failExport).toHaveBeenCalledWith(expect.objectContaining({ id: 51 }), {
      error: 'Something went wrong while exporting the MP4. Try again.',
    })
    expect(versions.failVersion).not.toHaveBeenCalled()
    expect(notifyExportOutcome).toHaveBeenCalledTimes(1)
    expect(notifyExportOutcome).toHaveBeenCalledWith({
      job: expect.objectContaining({ id: 51 }),
      status: 'failed',
      error: 'Something went wrong while exporting the MP4. Try again.',
    })
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith('[videos] Failed to process a video version:', 51, expect.any(Error))
  })

  it('cancels a running export: aborts the render and marks only the export cancelled', async () => {
    renderVideo.mockImplementation(hangUntilAborted())
    queueExports(exportJob())

    await startVideoRunner()
    await vi.waitFor(() => expect(renderVideo).toHaveBeenCalledTimes(1))
    cancelVideoVersion(51)
    await settle()

    expect(exportsDb.markExportCancelled).toHaveBeenCalledTimes(1)
    expect(exportsDb.markExportCancelled).toHaveBeenCalledWith(51)
    expect(versions.markVersionCancelled).not.toHaveBeenCalled()
    expect(notifyExportOutcome).not.toHaveBeenCalled()
  })

  it('aborts the export when the database reports a cancel request', async () => {
    renderVideo.mockImplementation(hangUntilAborted())
    queueExports(exportJob())

    await startVideoRunner()
    await vi.waitFor(() => expect(renderVideo).toHaveBeenCalledTimes(1))
    createProgressReporter.mock.calls[0][1].onCancelRequested()
    await settle()

    expect(exportsDb.markExportCancelled).toHaveBeenCalledTimes(1)
    expect(exportsDb.markExportCancelled).toHaveBeenCalledWith(51)
  })

  it('does not tell the owner about an export whose version was deleted while it ran', async () => {
    exportsDb.completeExport.mockResolvedValue(false)
    queueExports(exportJob())

    await startVideoRunner()
    await settle()

    expect(notifyExportOutcome).not.toHaveBeenCalled()
  })

  it('composes a version while an MP4 exports, one job of each type at a time', async () => {
    let finishExport
    let finishComposition

    renderVideo.mockImplementationOnce(() => new Promise(resolve => (finishExport = resolve)))
    composeVideo.mockImplementationOnce(() => new Promise(resolve => (finishComposition = resolve)))
    queueExports(exportJob({ id: 1 }), exportJob({ id: 2 }))
    queueVersions(job({ id: 3 }), job({ id: 4 }))

    await startVideoRunner()
    await vi.waitFor(() => expect(renderVideo).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(composeVideo).toHaveBeenCalledTimes(1))
    wakeVideoRunner()
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(renderedJobIds()).toEqual([1])
    expect(composedJobIds()).toEqual([3])

    finishComposition({ summary: 'Composed.', durationMs: 9000 })
    finishExport(renderResult())
    await settle(4)
    expect(versions.markPreviewReady.mock.calls.map(([item]) => item.id)).toEqual([3, 4])
    expect(exportsDb.completeExport.mock.calls.map(([item]) => item.id)).toEqual([1, 2])
  })

  it('runs one job at a time, compositions before exports, when the slot is shared', async () => {
    config.video.sharedSlot = true

    let finishExport

    renderVideo.mockImplementationOnce(() => new Promise(resolve => (finishExport = resolve)))
    queueExports(exportJob({ id: 1 }), exportJob({ id: 2 }))

    await startVideoRunner()
    await vi.waitFor(() => expect(renderVideo).toHaveBeenCalledTimes(1))
    queueVersions(job({ id: 3 }))
    wakeVideoRunner()
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(composeVideo).not.toHaveBeenCalled()

    finishExport(renderResult())
    await settle(3)

    expect(versions.markPreviewReady.mock.calls.map(([item]) => item.id)).toEqual([3])
    expect(exportsDb.completeExport.mock.calls.map(([item]) => item.id)).toEqual([1, 2])
    expect(renderedJobIds()).toEqual([1, 2])
    expect(composedJobIds()).toEqual([3])
    expect(composeVideo.mock.invocationCallOrder[0]).toBeLessThan(renderVideo.mock.invocationCallOrder[1])
  })

  it('fails the version with the sentence of a project error and tells the owner', async () => {
    composeVideo.mockRejectedValue(new VideoProjectError('The video did not pass its last check: boom.'))
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(versions.failVersion).toHaveBeenCalledTimes(1)
    expect(versions.failVersion).toHaveBeenCalledWith(expect.objectContaining({ id: 41 }), {
      error: 'The video did not pass its last check: boom.',
      message: 'Version 2 failed: The video did not pass its last check: boom.',
    })
    expect(notifyVersionOutcome).toHaveBeenCalledTimes(1)
    expect(notifyVersionOutcome).toHaveBeenCalledWith({
      job: expect.objectContaining({ id: 41 }),
      status: 'failed',
      error: 'The video did not pass its last check: boom.',
    })
  })

  it('hides an unexpected error behind a generic sentence and logs it', async () => {
    composeVideo.mockRejectedValue(new Error('model overloaded'))
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(versions.failVersion).toHaveBeenCalledTimes(1)
    expect(versions.failVersion).toHaveBeenCalledWith(expect.anything(), {
      error: 'Something went wrong while making this version. Try again.',
      message: 'Version 2 failed: Something went wrong while making this version. Try again.',
    })
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith('[videos] Failed to process a video version:', 41, expect.any(Error))
  })

  it('does not tell the owner when the version was deleted while it ran', async () => {
    versions.markPreviewReady.mockResolvedValue(false)
    queueVersions(job())

    await startVideoRunner()
    await settle()

    expect(notifyVersionOutcome).not.toHaveBeenCalled()
  })

  it('cancels the running version: aborts the agent and marks it cancelled, with no message or DM', async () => {
    composeVideo.mockImplementation((_job, options) => hangUntilAborted()(options))
    queueVersions(job())

    await startVideoRunner()
    await vi.waitFor(() => expect(composeVideo).toHaveBeenCalledTimes(1))
    cancelVideoVersion(41)
    await settle()

    expect(versions.markVersionCancelled).toHaveBeenCalledTimes(1)
    expect(versions.markVersionCancelled).toHaveBeenCalledWith(41)
    expect(versions.failVersion).not.toHaveBeenCalled()
    expect(notifyVersionOutcome).not.toHaveBeenCalled()
  })

  it('cancels a version while its thumbnail is drawn, without waiting for the capture', async () => {
    captureFrame.mockImplementation(options => hangUntilAborted()(options))
    queueVersions(job())

    await startVideoRunner()
    await vi.waitFor(() => expect(captureFrame).toHaveBeenCalledTimes(1))
    cancelVideoVersion(41)
    await settle()

    expect(versions.markVersionCancelled).toHaveBeenCalledTimes(1)
    expect(versions.markVersionCancelled).toHaveBeenCalledWith(41)
    expect(versions.markPreviewReady).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('stops claiming once stopped and ignores cancels of versions it does not run', async () => {
    queueVersions(job())
    await startVideoRunner()
    await settle()
    stopVideoRunner()
    versions.claimNextVersion.mockClear()

    wakeVideoRunner()
    cancelVideoVersion(999)
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(versions.claimNextVersion).not.toHaveBeenCalled()
  })

  it('logs a failed claim and keeps the runner alive', async () => {
    versions.claimNextVersion.mockRejectedValueOnce(new Error('db down')).mockResolvedValue(null)

    await startVideoRunner()
    await vi.waitFor(() => {
      expect(console.error).toHaveBeenCalledTimes(1)
      expect(console.error).toHaveBeenCalledWith('[videos] Failed to claim a queued video job:', expect.any(Error))
    })
  })

  it('logs when recording the outcome itself fails', async () => {
    versions.failVersion.mockRejectedValue(new Error('db down'))
    composeVideo.mockRejectedValue(new VideoProjectError('Nope.'))
    queueVersions(job())

    await startVideoRunner()
    await vi.waitFor(() => {
      expect(console.error).toHaveBeenCalledTimes(1)
      expect(console.error).toHaveBeenCalledWith(
        '[videos] Failed to record the outcome of a video job:',
        41,
        expect.any(Error)
      )
    })
  })
})
