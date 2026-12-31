import { describe, it, expect } from 'vitest'
import { toVideoDetail, toVideoSummary } from './video-render.js'

const CREATED_AT = new Date('2026-11-02T10:00:00Z')
const UPDATED_AT = new Date('2026-11-02T10:05:00Z')
const QUEUED_AT = new Date('2026-11-02T10:01:00Z')
const STARTED_AT = new Date('2026-11-02T10:02:00Z')
const BRIEF = { idea: 'Refunds in one click', repos: ['acme/shop'], format: '9:16', durationSeconds: 60 }
const PRODUCTION_VIDEO = { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, updatedAt: UPDATED_AT }

describe('toVideoSummary', () => {
  it('maps a row to a VideoSummary with no version yet', () => {
    const summary = toVideoSummary({
      id: 'v1',
      title: 'Refunds',
      stage: 'drafting',
      brief: BRIEF,
      parentVideoId: null,
      updatedAt: UPDATED_AT,
    })

    expect(summary).toEqual({
      id: 'v1',
      title: 'Refunds',
      status: 'drafting',
      phase: null,
      progress: null,
      etaSeconds: null,
      format: '9:16',
      durationSeconds: 60,
      repos: ['acme/shop'],
      parentVideoId: null,
      latestVersion: null,
      previewVersion: null,
      thumbnailVersion: null,
      startedAt: null,
      updatedAt: UPDATED_AT,
    })
  })

  it('names the video a variant comes from', () => {
    const summary = toVideoSummary({ ...PRODUCTION_VIDEO, parentVideoId: 'v0' })

    expect(summary.parentVideoId).toBe('v0')
  })
})

describe('toVideoSummary in production', () => {
  it('takes the status, phase and progress from the latest version and the newest thumbnail', () => {
    const summary = toVideoSummary(
      { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, updatedAt: UPDATED_AT },
      [
        { version: 3, status: 'running', phase: 'rendering', progress: 42, hasThumbnail: false },
        { version: 2, status: 'ready', phase: null, progress: 100, hasThumbnail: true },
        { version: 1, status: 'ready', phase: null, progress: 100, hasThumbnail: true },
      ]
    )

    expect(summary).toMatchObject({
      status: 'running',
      phase: 'rendering',
      progress: 42,
      latestVersion: 3,
      thumbnailVersion: 2,
    })
  })

  it('takes the time left and the start of a running version', () => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 1, status: 'running', etaSeconds: 90, queuedAt: QUEUED_AT, startedAt: STARTED_AT },
    ])

    expect(summary).toMatchObject({ status: 'running', etaSeconds: 90, startedAt: STARTED_AT })
  })

  it('starts a queued version when it was queued, even after an earlier attempt ran', () => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 1, status: 'queued', etaSeconds: null, queuedAt: QUEUED_AT, startedAt: STARTED_AT },
    ])

    expect(summary).toMatchObject({ status: 'queued', etaSeconds: null, startedAt: QUEUED_AT })
  })

  it.each(['ready', 'failed', 'cancelled'])('has no start once the latest version is %s', status => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 1, status, etaSeconds: null, queuedAt: QUEUED_AT, startedAt: STARTED_AT },
    ])

    expect(summary.startedAt).toBeNull()
  })

  it('takes the format and the duration of the newest version whose preview is ready', () => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 3, status: 'running', previewReady: false, width: null, height: null, durationMs: null },
      { version: 2, status: 'failed', previewReady: true, width: 1080, height: 1080, durationMs: 44_600 },
      { version: 1, status: 'ready', previewReady: true, width: 1920, height: 1080, durationMs: 30_000 },
    ])

    expect(summary).toMatchObject({ format: '1:1', durationSeconds: 45, previewVersion: 2 })
  })

  it('keeps the brief format and duration while no preview is ready', () => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 1, status: 'running', previewReady: false, width: null, height: null, durationMs: null },
    ])

    expect(summary).toMatchObject({ format: '9:16', durationSeconds: 60, previewVersion: null })
  })

  it('takes the length of the storyboard over the one of the brief while no preview is ready', () => {
    const summary = toVideoSummary({ ...PRODUCTION_VIDEO, storyboardSeconds: 16.5 }, [])

    expect(summary).toMatchObject({ durationSeconds: 16.5 })
  })

  it('keeps the brief format when the project of the preview has no known size and the brief duration before the mp4', () => {
    const summary = toVideoSummary(PRODUCTION_VIDEO, [
      { version: 1, status: 'running', previewReady: true, width: 800, height: null, durationMs: null },
    ])

    expect(summary).toMatchObject({ format: '9:16', durationSeconds: 60, previewVersion: 1 })
  })
})

describe('toVideoDetail', () => {
  it('maps a row and its messages to a VideoDetail with no versions yet', () => {
    const messages = [
      { id: 1, role: 'assistant', content: 'Here it is.', attachments: [], version: null, createdAt: UPDATED_AT },
    ]
    const storyboard = { title: 'Refunds', scenes: [] }

    const detail = toVideoDetail({
      id: 'v1',
      title: 'Refunds',
      stage: 'storyboard',
      brief: BRIEF,
      storyboard,
      storyboardError: null,
      pendingRequest: null,
      parentVideoId: null,
      createdAt: CREATED_AT,
      updatedAt: UPDATED_AT,
      messages,
    })

    expect(detail).toEqual({
      id: 'v1',
      title: 'Refunds',
      status: 'storyboard',
      stage: 'storyboard',
      brief: BRIEF,
      storyboard,
      storyboardError: null,
      pendingRequest: null,
      parentVideoId: null,
      messages,
      versions: [],
      queuePosition: null,
      createdAt: CREATED_AT,
      updatedAt: UPDATED_AT,
    })
  })
})

describe('toVideoDetail with a voiceover', () => {
  const hook = { id: 'a1', title: 'Hook', start: 0, end: 2, narration: 'Some orders you place every single month.' }
  const end = { id: 'b2', title: 'End', start: 2, end: 10, narration: '' }
  const video = {
    id: 'v1',
    title: 'Refunds',
    stage: 'storyboard',
    brief: { ...BRIEF, voiceover: true },
    storyboard: { title: 'Refunds', scenes: [hook, end] },
    storyboardNotices: { missingImages: ['Acme Pay'], missingLibraries: [] },
    messages: [],
  }

  it('adds how long each scene takes to say and the scenes whose voiceover does not fit', () => {
    const detail = toVideoDetail(video)

    expect(detail.storyboard.scenes).toEqual([
      { ...hook, narrationSeconds: 2.7 },
      { ...end, narrationSeconds: 0 },
    ])
    expect(detail.storyboardNotices).toEqual({
      missingImages: ['Acme Pay'],
      missingLibraries: [],
      longNarrations: ['1. Hook'],
    })
  })

  it('takes the real length of the recorded audio over the estimate', () => {
    const detail = toVideoDetail(video, { narrationDurations: new Map([['a1', 1900]]) })

    expect(detail.storyboard.scenes.map(scene => scene.narrationSeconds)).toEqual([1.9, 0])
    expect(detail.storyboardNotices.longNarrations).toEqual([])
  })

  it('leaves the storyboard and its notices as stored when the video has no voiceover', () => {
    const detail = toVideoDetail({ ...video, brief: BRIEF })

    expect(detail.storyboard).toBe(video.storyboard)
    expect(detail.storyboardNotices).toBe(video.storyboardNotices)
  })

  it('has nothing to add while there is no storyboard yet', () => {
    const detail = toVideoDetail({ ...video, storyboard: null, storyboardNotices: null })

    expect(detail.storyboard).toBeNull()
    expect(detail.storyboardNotices).toBeNull()
  })
})

describe('toVideoDetail in production', () => {
  it('maps each version with its frames, newest first, and passes the queue position through', () => {
    const version = {
      id: 11,
      version: 2,
      kind: 'compose',
      status: 'queued',
      phase: null,
      progress: null,
      step: null,
      etaSeconds: null,
      events: [{ at: '2026-11-02T10:00:00.000Z', text: 'Reading the brief' }],
      request: 'Make it orange.',
      basedOn: 1,
      summary: 'internal',
      error: null,
      resume: false,
      previewReady: false,
      hasVideo: false,
      hasThumbnail: false,
      hasVoiceover: false,
      hasPlacedVoiceover: false,
      durationMs: null,
      sizeBytes: null,
      storyboard: null,
      exportStatus: null,
      exportProgress: null,
      exportEtaSeconds: null,
      exportError: null,
      exportSubtitles: false,
      createdAt: CREATED_AT,
      startedAt: null,
      finishedAt: null,
    }
    const older = {
      ...version,
      id: 10,
      version: 1,
      status: 'ready',
      request: null,
      basedOn: null,
      exportStatus: 'running',
      exportProgress: 40,
      exportEtaSeconds: 95,
      exportSubtitles: true,
      storyboard: { scenes: [{ id: 'hook', start: 0, end: 4, title: 'Hook', visual: 'A logo', sources: [] }] },
    }
    const frames = [
      { id: 5, versionId: 10, times: [1, 2], createdAt: CREATED_AT },
      { id: 6, versionId: 10, times: [3], createdAt: UPDATED_AT },
    ]

    const detail = toVideoDetail(
      { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, messages: [] },
      { versions: [version, older], frames, queuePosition: 2 }
    )

    expect(detail.status).toBe('queued')
    expect(detail.queuePosition).toBe(2)
    expect(detail.versions).toHaveLength(2)
    expect(detail.versions[0]).toEqual({
      version: 2,
      kind: 'compose',
      status: 'queued',
      phase: null,
      progress: null,
      step: null,
      etaSeconds: null,
      events: version.events,
      frames: [],
      request: 'Make it orange.',
      basedOn: 1,
      error: null,
      previewReady: false,
      hasVideo: false,
      hasThumbnail: false,
      hasVoiceover: false,
      hasSubtitles: false,
      durationMs: null,
      sizeBytes: null,
      scenes: [],
      export: { status: null, progress: null, etaSeconds: null, error: null, subtitles: false },
      createdAt: CREATED_AT,
      startedAt: null,
      finishedAt: null,
    })
    expect(detail.versions[1].export).toEqual({
      status: 'running',
      progress: 40,
      etaSeconds: 95,
      error: null,
      subtitles: true,
    })
    expect(detail.versions[1].scenes).toEqual([{ id: 'hook', title: 'Hook', start: 0, end: 4 }])
    expect(detail.versions[1].frames).toEqual([
      { id: 5, times: [1, 2], createdAt: CREATED_AT },
      { id: 6, times: [3], createdAt: UPDATED_AT },
    ])
  })

  it('gives a scene of a version stored without an id the id the storyboard shows for it', () => {
    const storyboard = {
      scenes: [
        { start: 0, end: 4, title: 'Hook' },
        { id: 'send', start: 4, end: 9, title: 'Send' },
      ],
    }
    const versions = [{ id: 11, version: 1, status: 'ready', events: [], previewReady: true, storyboard }]

    const detail = toVideoDetail(
      { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, messages: [] },
      { versions, frames: [], queuePosition: null }
    )

    expect(detail.versions[0].scenes).toEqual([
      { id: 'scene-1', title: 'Hook', start: 0, end: 4 },
      { id: 'send', title: 'Send', start: 4, end: 9 },
    ])
  })

  it('offers subtitles only for a ready version whose voices were placed', () => {
    const base = { version: 1, status: 'ready', events: [], previewReady: true, hasPlacedVoiceover: true }
    const versions = [
      { ...base, id: 13, version: 3 },
      { ...base, id: 12, version: 2, hasPlacedVoiceover: false },
      { ...base, id: 11, previewReady: false },
    ]

    const detail = toVideoDetail(
      { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, messages: [] },
      { versions, frames: [], queuePosition: null }
    )

    expect(detail.versions.map(version => version.hasSubtitles)).toEqual([true, false, false])
  })

  it('says which versions kept a voiceover script', () => {
    const base = { version: 1, status: 'ready', events: [], previewReady: true }
    const versions = [
      { ...base, id: 13, version: 3, hasVoiceover: true },
      { ...base, id: 12, version: 2, hasVoiceover: false },
    ]

    const detail = toVideoDetail(
      { id: 'v1', title: 'Refunds', stage: 'production', brief: BRIEF, messages: [] },
      { versions, frames: [], queuePosition: null }
    )

    expect(detail.versions.map(version => version.hasVoiceover)).toEqual([true, false])
  })
})
