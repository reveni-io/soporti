import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { exampleProjectFixture } from '../video/__fixtures__/example-project.js'
import { MAX_NARRATION_LENGTH, VIDEO_SOURCE_PULL_REQUEST } from '../constants.js'

vi.mock('../db/videos.js', () => {
  return {
    listVideoSummaries: vi.fn(),
    createVideo: vi.fn(),
    getVideo: vi.fn(),
    claimStoryboardDraft: vi.fn(),
    editBrief: vi.fn(),
    editStoryboard: vi.fn(),
    deleteVideo: vi.fn(),
  }
})
vi.mock('../db/video-versions.js', () => {
  return {
    cancelLatestVersion: vi.fn(),
    createChangeRequest: vi.fn(),
    createVariant: vi.fn(),
    getOwnedVersion: vi.fn(),
    getOwnedVersionVoiceover: vi.fn(),
    getQueuePosition: vi.fn(),
    getVersionMedia: vi.fn(),
    listActiveVersionIds: vi.fn(),
    listInstantVersions: vi.fn(),
    listFrames: vi.fn(),
    listVersionSummaries: vi.fn(),
    listVersions: vi.fn(),
    retryVersion: vi.fn(),
    startProduction: vi.fn(),
  }
})
vi.mock('../db/video-exports.js', () => ({ cancelExport: vi.fn(), requestExport: vi.fn() }))
vi.mock('../db/video-files.js', () => {
  return { getFrameImage: vi.fn(), loadVideoAssets: vi.fn(), readProjectFiles: vi.fn() }
})
vi.mock('../db/video-shares.js', () => ({ createOrRefreshVideoShare: vi.fn() }))
vi.mock('../db/attachment-images.js', () => ({ findOwnedAttachmentImageIds: vi.fn(), getAttachmentImages: vi.fn() }))
vi.mock('../video/brief.js', async importOriginal => {
  const { briefImageIds, parseAttachments } = await importOriginal()

  return { parseBrief: vi.fn(), briefTitle: vi.fn(), parseIdea: vi.fn(), briefImageIds, parseAttachments }
})
vi.mock('../video/brief-suggestion.js', () => ({ suggestBrief: vi.fn() }))
vi.mock('../shortcut/client.js', () => ({ isConfigured: vi.fn(), getStory: vi.fn() }))
vi.mock('../video/storyboard.js', () => ({ startStoryboardDraft: vi.fn(), cancelStoryboardDraft: vi.fn() }))
vi.mock('../video/runner.js', () => ({ cancelVideoVersion: vi.fn(), wakeVideoRunner: vi.fn() }))
vi.mock('../voice/client.js', () => ({ isSpeechReady: vi.fn() }))
vi.mock('../video/voiceover.js', async () => {
  const { VoiceoverUnavailableError } = await vi.importActual('../video/voiceover.js')

  return {
    VoiceoverUnavailableError,
    loadNarrationDurations: vi.fn(),
    loadRecordedVoice: vi.fn(),
    narrationDurations: vi.fn(),
    readSceneVoice: vi.fn(),
  }
})
vi.mock('../video/version-voiceover.js', () => ({ loadVersionVoiceover: vi.fn() }))

const { listVideoSummaries, createVideo, getVideo, claimStoryboardDraft, editBrief, editStoryboard, deleteVideo } =
  await import('../db/videos.js')
const versions = await import('../db/video-versions.js')
const videoExports = await import('../db/video-exports.js')
const files = await import('../db/video-files.js')
const { createOrRefreshVideoShare } = await import('../db/video-shares.js')
const { findOwnedAttachmentImageIds } = await import('../db/attachment-images.js')
const { parseBrief, briefTitle, parseIdea } = await import('../video/brief.js')
const { suggestBrief } = await import('../video/brief-suggestion.js')
const shortcut = await import('../shortcut/client.js')
const { startStoryboardDraft, cancelStoryboardDraft } = await import('../video/storyboard.js')
const { cancelVideoVersion, wakeVideoRunner } = await import('../video/runner.js')
const { isSpeechReady } = await import('../voice/client.js')
const { VoiceoverUnavailableError, loadNarrationDurations, loadRecordedVoice, narrationDurations, readSceneVoice } =
  await import('../video/voiceover.js')
const { SpeechProviderError } = await import('../voice/speech-error.js')
const { loadVersionVoiceover } = await import('../video/version-voiceover.js')
const { default: videosRouter } = await import('./videos.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const RECORDED = { voice: { provider: 'cartesia', id: 'voice-clara' }, stored: new Map() }
const BRIEF = { idea: 'Share a report in one click', repos: ['acme/shop'], format: '16:9', durationSeconds: 30 }
const TIMESTAMP = '2026-11-02T10:00:00.000Z'
const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
const PULL_REQUEST_TITLE = 'Add recurring orders'
const TASK_TOOL_NAME = 'Shortcut'
const SAVED_BRIEF = {
  idea: 'Share a report in one click',
  repos: ['acme/shop'],
  path: null,
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 30,
  pace: 'relaxed',
  attachments: [{ name: 'logo.png', imageId: IMAGE_ID }],
  voiceover: false,
}
const SCENES = [{ id: 'hook', start: 0, end: 30, title: 'Hook', sources: [] }]
const VOICE_REQUIRED_RE = /needs a voice to read it/

function videoRow(overrides = {}) {
  return {
    id: VIDEO_ID,
    title: 'Share a report in one click',
    stage: 'storyboard',
    brief: BRIEF,
    storyboard: null,
    storyboardNotices: null,
    storyboardError: null,
    parentVideoId: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    messages: [],
    ...overrides,
  }
}

describe('videos routes', () => {
  let app
  let consoleError

  beforeEach(() => {
    vi.clearAllMocks()
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    versions.listVersions.mockResolvedValue([])
    versions.listFrames.mockResolvedValue([])
    loadVersionVoiceover.mockResolvedValue([])
    versions.listVersionSummaries.mockResolvedValue([])
    versions.listActiveVersionIds.mockResolvedValue([])
    loadNarrationDurations.mockResolvedValue(new Map())
    loadRecordedVoice.mockResolvedValue(RECORDED)
    narrationDurations.mockReturnValue(new Map())
    app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      req.user = { id: 7 }
      next()
    })
    app.use('/', videosRouter)
  })

  describe('GET /', () => {
    it('returns the summaries of the user videos', async () => {
      listVideoSummaries.mockResolvedValue([videoRow({ stage: 'drafting' })])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.videos).toEqual([
        {
          id: VIDEO_ID,
          title: 'Share a report in one click',
          status: 'drafting',
          phase: null,
          progress: null,
          etaSeconds: null,
          format: '16:9',
          durationSeconds: 30,
          repos: ['acme/shop'],
          parentVideoId: null,
          latestVersion: null,
          previewVersion: null,
          thumbnailVersion: null,
          startedAt: null,
          updatedAt: TIMESTAMP,
        },
      ])
      expect(listVideoSummaries).toHaveBeenCalledWith(7)
    })

    it('returns 500 when the DB fails', async () => {
      listVideoSummaries.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to load your videos.' })
    })
  })

  describe('POST /brief-suggestion', () => {
    it('fills in the brief from the idea and returns what it deduced and the pull request it links to', async () => {
      const answered = {
        suggestion: { fields: { repos: ['acme/shop'], format: '9:16' }, candidates: [] },
        source: {
          kind: VIDEO_SOURCE_PULL_REQUEST,
          repo: 'acme/shop',
          number: 4,
          title: 'Reports',
          branch: 'feat/reports',
        },
        sourceError: null,
      }

      parseIdea.mockReturnValue({ value: 'A vertical tour of the reports page' })
      suggestBrief.mockResolvedValue(answered)

      const res = await request(app).post('/brief-suggestion').send({ idea: '  A vertical tour of the reports page ' })

      expect(res.status).toBe(200)
      expect(res.body).toEqual(answered)
      expect(parseIdea).toHaveBeenCalledTimes(1)
      expect(parseIdea).toHaveBeenCalledWith('  A vertical tour of the reports page ')
      expect(suggestBrief).toHaveBeenCalledTimes(1)
      expect(suggestBrief).toHaveBeenCalledWith('A vertical tour of the reports page', {
        userId: 7,
        signal: expect.any(AbortSignal),
      })
    })

    it('rejects an invalid idea with 400 without asking the model', async () => {
      parseIdea.mockReturnValue({ error: 'Describe the idea of the video.' })

      const res = await request(app).post('/brief-suggestion').send({ idea: '' })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Describe the idea of the video.' })
      expect(suggestBrief).not.toHaveBeenCalled()
    })

    it('returns a generic 500 when the deduction fails', async () => {
      parseIdea.mockReturnValue({ value: 'A tour' })
      suggestBrief.mockRejectedValue(new Error('provider exploded'))

      const res = await request(app).post('/brief-suggestion').send({ idea: 'A tour' })

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to fill in the brief.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to fill in a video brief:', expect.any(Error))
    })
  })

  describe('GET /story-tools', () => {
    it('names the task tools a video can start from', async () => {
      shortcut.isConfigured.mockResolvedValue(true)

      const res = await request(app).get('/story-tools')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ storyTools: [TASK_TOOL_NAME] })
    })

    it('names none when no task tool is connected', async () => {
      shortcut.isConfigured.mockResolvedValue(false)

      const res = await request(app).get('/story-tools')

      expect(res.body).toEqual({ storyTools: [] })
    })

    it('returns a generic 500 when the check fails', async () => {
      shortcut.isConfigured.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/story-tools')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to list the task tools.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to list the task tools for videos:', expect.any(Error))
    })
  })

  describe('POST /', () => {
    it('creates the video, starts drafting its storyboard and returns 201 with the detail', async () => {
      parseBrief.mockResolvedValue({ value: BRIEF })
      briefTitle.mockReturnValue('Share a report in one click')
      createVideo.mockResolvedValue(VIDEO_ID)
      getVideo.mockResolvedValue(videoRow({ stage: 'drafting' }))

      const res = await request(app).post('/').send({ brief: BRIEF })

      expect(res.status).toBe(201)
      expect(res.body.video).toMatchObject({
        id: VIDEO_ID,
        status: 'drafting',
        stage: 'drafting',
        versions: [],
        queuePosition: null,
      })
      expect(parseBrief).toHaveBeenCalledWith(BRIEF, 7)
      expect(createVideo).toHaveBeenCalledWith(7, { title: 'Share a report in one click', brief: BRIEF })
      expect(startStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(startStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('creates a video with a voiceover when there is a voice to read it', async () => {
      const brief = { ...BRIEF, voiceover: true }
      parseBrief.mockResolvedValue({ value: brief })
      briefTitle.mockReturnValue('Share a report in one click')
      isSpeechReady.mockResolvedValue(true)
      createVideo.mockResolvedValue(VIDEO_ID)
      getVideo.mockResolvedValue(videoRow({ stage: 'drafting', brief }))

      const res = await request(app).post('/').send({ brief })

      expect(res.status).toBe(201)
      expect(createVideo).toHaveBeenCalledTimes(1)
      expect(createVideo).toHaveBeenCalledWith(7, { title: 'Share a report in one click', brief })
    })

    it('returns 422 for a voiceover without a voice to read it, creating nothing', async () => {
      parseBrief.mockResolvedValue({ value: { ...BRIEF, voiceover: true } })
      isSpeechReady.mockResolvedValue(false)

      const res = await request(app)
        .post('/')
        .send({ brief: { ...BRIEF, voiceover: true } })

      expect(res.status).toBe(422)
      expect(res.body).toEqual({
        error:
          'A voiceover needs a voice to read it. Ask an admin to set up a voice provider in /admin → Voice, or turn the voiceover off.',
      })
      expect(createVideo).not.toHaveBeenCalled()
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('names the video after the title of the pull request its idea links to', async () => {
      parseBrief.mockResolvedValue({ value: BRIEF, sourceTitle: PULL_REQUEST_TITLE })
      briefTitle.mockReturnValue(PULL_REQUEST_TITLE)
      createVideo.mockResolvedValue(VIDEO_ID)
      getVideo.mockResolvedValue(videoRow({ stage: 'drafting' }))

      const res = await request(app).post('/').send({ brief: BRIEF })

      expect(res.status).toBe(201)
      expect(briefTitle).toHaveBeenCalledTimes(1)
      expect(briefTitle).toHaveBeenCalledWith(BRIEF, PULL_REQUEST_TITLE)
      expect(createVideo).toHaveBeenCalledTimes(1)
      expect(createVideo).toHaveBeenCalledWith(7, { title: PULL_REQUEST_TITLE, brief: BRIEF })
    })

    it('returns 400 with the brief error', async () => {
      parseBrief.mockResolvedValue({ error: 'The repo acme/shop is not available.' })

      const res = await request(app).post('/').send({ brief: BRIEF })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'The repo acme/shop is not available.' })
      expect(createVideo).not.toHaveBeenCalled()
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 500 when creating fails', async () => {
      parseBrief.mockRejectedValue(new Error('GitHub down'))

      const res = await request(app).post('/').send({ brief: BRIEF })

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to create the video.' })
    })
  })

  describe('GET /:id', () => {
    it('returns the detail of an owned video', async () => {
      const messages = [
        { id: 1, role: 'assistant', content: 'Here it is.', attachments: [], version: null, createdAt: TIMESTAMP },
      ]
      const storyboardNotices = { missingImages: ['Acme Pay'], missingLibraries: ['@acme/kit'] }
      getVideo.mockResolvedValue(videoRow({ storyboardError: 'Try again.', storyboardNotices, messages }))

      const res = await request(app).get(`/${VIDEO_ID}`)

      expect(res.status).toBe(200)
      expect(res.body.video).toEqual({
        id: VIDEO_ID,
        title: 'Share a report in one click',
        status: 'storyboard',
        stage: 'storyboard',
        brief: BRIEF,
        storyboard: null,
        storyboardNotices,
        storyboardError: 'Try again.',
        parentVideoId: null,
        messages,
        versions: [],
        queuePosition: null,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      })
      expect(getVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('returns 404 for a video that is missing or owned by someone else', async () => {
      getVideo.mockResolvedValue(null)

      const res = await request(app).get(`/${VIDEO_ID}`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Video not found.' })
    })

    it('returns 400 for an invalid id', async () => {
      const res = await request(app).get('/not-a-uuid')

      expect(res.status).toBe(400)
      expect(getVideo).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getVideo.mockRejectedValue(new Error('boom'))

      const res = await request(app).get(`/${VIDEO_ID}`)

      expect(res.status).toBe(500)
    })
  })

  describe('POST /:id/messages', () => {
    it('stores the request, starts the revision and returns 202', async () => {
      getVideo.mockResolvedValueOnce(videoRow()).mockResolvedValueOnce(videoRow({ stage: 'drafting' }))
      claimStoryboardDraft.mockResolvedValue(true)

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: '  Shorter intro  ' })

      expect(res.status).toBe(202)
      expect(res.body.video.stage).toBe('drafting')
      expect(claimStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(claimStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7, {
        message: { content: 'Shorter intro', attachments: [], instants: [] },
      })
      expect(startStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(startStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('stores the files of a message, even one with no text', async () => {
      const attachments = [
        { name: 'logo.png', imageId: IMAGE_ID },
        { name: 'notes.txt', text: 'Show the export first.' },
      ]
      findOwnedAttachmentImageIds.mockResolvedValue(new Set([IMAGE_ID]))
      getVideo.mockResolvedValueOnce(videoRow()).mockResolvedValueOnce(videoRow({ stage: 'drafting' }))
      claimStoryboardDraft.mockResolvedValue(true)

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: '  ', attachments })

      expect(res.status).toBe(202)
      expect(findOwnedAttachmentImageIds).toHaveBeenCalledTimes(1)
      expect(findOwnedAttachmentImageIds).toHaveBeenCalledWith([IMAGE_ID], 7)
      expect(claimStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(claimStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7, {
        message: { content: '', attachments, instants: [] },
      })
    })

    it('returns 400 for a text that is not a string, even with files', async () => {
      getVideo.mockResolvedValue(videoRow())

      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 42, attachments: [{ name: 'notes.txt', text: 'Notes' }] })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Write a message.' })
      expect(claimStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 400 for an image of another user or more than five files', async () => {
      findOwnedAttachmentImageIds.mockResolvedValue(new Set())
      const file = { name: 'notes.txt', text: 'Notes' }

      const foreign = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Use it', attachments: [{ name: 'logo.png', imageId: IMAGE_ID }] })
      const tooMany = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Use them', attachments: Array(6).fill(file) })

      expect(foreign.status).toBe(400)
      expect(foreign.body).toEqual({ error: 'The image "logo.png" is no longer available. Attach it again.' })
      expect(tooMany.status).toBe(400)
      expect(tooMany.body).toEqual({ error: 'Attach at most 5 files.' })
      expect(getVideo).not.toHaveBeenCalled()
    })

    it('returns 400 for an empty or too long message', async () => {
      const empty = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: '   ' })
      const tooLong = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'a'.repeat(4001) })

      expect(empty.status).toBe(400)
      expect(empty.body).toEqual({ error: 'Write a message.' })
      expect(tooLong.status).toBe(400)
      expect(getVideo).not.toHaveBeenCalled()
    })

    it('returns 404 for a video that is missing or not owned', async () => {
      getVideo.mockResolvedValue(null)

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Shorter intro' })

      expect(res.status).toBe(404)
      expect(claimStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 409 while the storyboard is being drafted', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'drafting' }))

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Shorter intro' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'The storyboard is still being drafted. Wait for it to finish.' })
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 409 when another request claimed the draft first', async () => {
      getVideo.mockResolvedValue(videoRow())
      claimStoryboardDraft.mockResolvedValue(false)

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Shorter intro' })

      expect(res.status).toBe(409)
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getVideo.mockRejectedValue(new Error('boom'))

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Shorter intro' })

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to send the message.' })
    })
  })

  describe('POST /:id/storyboard', () => {
    it('drafts the storyboard again and returns 202', async () => {
      getVideo
        .mockResolvedValueOnce(videoRow({ storyboardError: 'Try again.' }))
        .mockResolvedValueOnce(videoRow({ stage: 'drafting' }))
      claimStoryboardDraft.mockResolvedValue(true)

      const res = await request(app).post(`/${VIDEO_ID}/storyboard`)

      expect(res.status).toBe(202)
      expect(res.body.video.status).toBe('drafting')
      expect(claimStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(claimStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7, { message: null })
      expect(startStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('returns 409 while drafting and in production', async () => {
      getVideo
        .mockResolvedValueOnce(videoRow({ stage: 'drafting' }))
        .mockResolvedValueOnce(videoRow({ stage: 'production' }))

      const drafting = await request(app).post(`/${VIDEO_ID}/storyboard`)
      const production = await request(app).post(`/${VIDEO_ID}/storyboard`)

      expect(drafting.status).toBe(409)
      expect(production.status).toBe(409)
      expect(production.body).toEqual({
        error: 'The video is already in production: its storyboard cannot be drafted again.',
      })
      expect(claimStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 404 for a video that is missing or not owned', async () => {
      getVideo.mockResolvedValue(null)

      const res = await request(app).post(`/${VIDEO_ID}/storyboard`)

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      getVideo.mockRejectedValue(new Error('boom'))

      const res = await request(app).post(`/${VIDEO_ID}/storyboard`)

      expect(res.status).toBe(500)
    })
  })

  describe('PUT /:id/storyboard', () => {
    const STORYBOARD = {
      title: 'Reports',
      durationSeconds: 30,
      scenes: [
        { id: 'hook', start: 0, end: 10, title: 'Hook', visual: 'Logo', onScreenText: 'Reports', sources: [] },
        { id: 'share', start: 10, end: 30, title: 'Share', visual: 'Button', onScreenText: 'Share', sources: [] },
      ],
    }
    const EDIT = {
      scenes: [
        { id: 'share', onScreenText: 'Share it', durationSeconds: 12 },
        { id: 'hook', onScreenText: 'Reports', durationSeconds: 4.5 },
      ],
    }

    function editAgainst(storyboard) {
      editStoryboard.mockImplementation(async (_id, _userId, applyEdit) => {
        const edited = applyEdit(storyboard)

        if (edited.error) return { status: 'invalid', error: edited.error }

        getVideo.mockResolvedValue(videoRow({ storyboard: edited.value }))
        return { status: 'ok' }
      })
    }

    it('saves the scenes in the new order with their text and length and returns the detail', async () => {
      editAgainst(STORYBOARD)

      const res = await request(app).put(`/${VIDEO_ID}/storyboard`).send(EDIT)

      expect(res.status).toBe(200)
      expect(editStoryboard).toHaveBeenCalledTimes(1)
      expect(editStoryboard).toHaveBeenCalledWith(VIDEO_ID, 7, expect.any(Function))
      expect(res.body.video.storyboard).toEqual({
        ...STORYBOARD,
        durationSeconds: 16.5,
        scenes: [
          { ...STORYBOARD.scenes[1], onScreenText: 'Share it', start: 0, end: 12 },
          { ...STORYBOARD.scenes[0], start: 12, end: 16.5 },
        ],
      })
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('saves the voiceover of a scene and keeps the stored one of a scene that does not send it', async () => {
      const narrated = {
        ...STORYBOARD,
        scenes: STORYBOARD.scenes.map(item => ({ ...item, narration: `Say ${item.title}` })),
      }
      editAgainst(narrated)

      const res = await request(app)
        .put(`/${VIDEO_ID}/storyboard`)
        .send({
          scenes: [
            { id: 'hook', onScreenText: 'Reports', narration: 'Every report, one click away.', durationSeconds: 10 },
            { id: 'share', onScreenText: 'Share', durationSeconds: 20 },
          ],
        })

      expect(res.status).toBe(200)
      expect(res.body.video.storyboard.scenes.map(item => item.narration)).toEqual([
        'Every report, one click away.',
        'Say Share',
      ])
    })

    it('returns 400 for a voiceover that is not text or too long', async () => {
      const cases = [
        [42, 'The voiceover of every scene must be text.'],
        [
          'x'.repeat(MAX_NARRATION_LENGTH + 1),
          `The voiceover of a scene is too long (max ${MAX_NARRATION_LENGTH} characters).`,
        ],
      ]

      for (const [narration, error] of cases) {
        const res = await request(app)
          .put(`/${VIDEO_ID}/storyboard`)
          .send({ scenes: [{ id: 'hook', onScreenText: 'Hi', narration, durationSeconds: 10 }] })

        expect(res.status).toBe(400)
        expect(res.body).toEqual({ error })
      }
      expect(editStoryboard).not.toHaveBeenCalled()
    })

    it('returns 400 for an invalid edit without touching the video', async () => {
      const res = await request(app)
        .put(`/${VIDEO_ID}/storyboard`)
        .send({ scenes: [{ id: 'hook', onScreenText: 'Hi', durationSeconds: 2 }] })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'The video must last from 5 to 90 seconds in total.' })
      expect(editStoryboard).not.toHaveBeenCalled()
    })

    it('returns 400 when a scene is no longer in the storyboard', async () => {
      editAgainst(STORYBOARD)

      const res = await request(app)
        .put(`/${VIDEO_ID}/storyboard`)
        .send({ scenes: [{ id: 'ghost', onScreenText: 'Boo', durationSeconds: 10 }] })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'A scene of the edit is no longer in the storyboard.' })
    })

    it('returns 404 for a video that is missing or owned by someone else', async () => {
      editStoryboard.mockResolvedValue({ status: 'not_found' })

      const res = await request(app).put(`/${VIDEO_ID}/storyboard`).send(EDIT)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Video not found.' })
    })

    it('returns 409 while the storyboard is drafted again, in production or before there is one', async () => {
      const cases = [
        ['drafting', 'The storyboard is still being drafted. Wait for it to finish.'],
        ['production', 'The video is already in production: its storyboard can no longer be edited.'],
        ['storyboard', 'The video has no storyboard to edit yet.'],
      ]

      for (const [stage, error] of cases) {
        editStoryboard.mockResolvedValueOnce({ status: 'conflict', stage })

        const res = await request(app).put(`/${VIDEO_ID}/storyboard`).send(EDIT)

        expect(res.status).toBe(409)
        expect(res.body).toEqual({ error })
      }
    })

    it('returns 500 when the DB fails', async () => {
      editStoryboard.mockRejectedValue(new Error('boom'))

      const res = await request(app).put(`/${VIDEO_ID}/storyboard`).send(EDIT)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to save the storyboard.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to save an edited storyboard:', expect.any(Error))
    })
  })

  describe('PUT /:id/brief', () => {
    function savedVideo(overrides = {}) {
      return videoRow({ brief: SAVED_BRIEF, storyboard: { durationSeconds: 30, scenes: SCENES }, ...overrides })
    }

    function editTo(brief, video = savedVideo()) {
      getVideo.mockResolvedValue(video)
      parseBrief.mockResolvedValue({ value: brief })
      editBrief.mockImplementation(async (_id, _userId, planEdit) => {
        const plan = planEdit(video)

        return plan ? { status: 'ok', redraft: plan.redraft } : { status: 'idle' }
      })
    }

    it('saves a new pace for the next version and keeps the storyboard', async () => {
      const brief = { ...SAVED_BRIEF, pace: 'fast' }
      editTo(brief)

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief })

      expect(res.status).toBe(200)
      expect(res.body.video.id).toBe(VIDEO_ID)
      expect(parseBrief).toHaveBeenCalledTimes(1)
      expect(parseBrief).toHaveBeenCalledWith(brief, 7, {
        keptImageIds: new Set([IMAGE_ID]),
        keptRepos: new Set(['acme/shop']),
        savedBrief: SAVED_BRIEF,
      })
      expect(editBrief).toHaveBeenCalledTimes(1)
      expect(editBrief.mock.calls[0][0]).toBe(VIDEO_ID)
      expect(editBrief.mock.calls[0][1]).toBe(7)
      expect(editBrief.mock.calls[0][2](savedVideo()).title).toBeNull()
      expect(briefTitle).not.toHaveBeenCalled()
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('names the video after the pull request a changed link points to when it saves the brief', async () => {
      const brief = { ...SAVED_BRIEF, idea: 'https://github.com/acme/shop/pull/482' }

      editTo(brief)
      parseBrief.mockResolvedValue({ value: brief, sourceTitle: PULL_REQUEST_TITLE })
      briefTitle.mockReturnValue(PULL_REQUEST_TITLE)

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief })

      expect(res.status).toBe(202)
      expect(briefTitle).toHaveBeenCalledTimes(1)
      expect(briefTitle).toHaveBeenCalledWith(brief, PULL_REQUEST_TITLE)
      expect(editBrief).toHaveBeenCalledTimes(1)
      expect(editBrief.mock.calls[0][2](savedVideo())).toMatchObject({ brief, title: PULL_REQUEST_TITLE })
    })

    it.each([
      ['the audience', { audience: 'sales' }],
      ['the language', { language: 'es' }],
      ['the length', { durationSeconds: 60 }],
      ['the repos', { repos: ['acme/shop', 'acme/ui'] }],
    ])('drafts the storyboard again after a change to %s and returns 202', async (_name, change) => {
      editTo({ ...SAVED_BRIEF, ...change })

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { ...SAVED_BRIEF, ...change } })

      expect(res.status).toBe(202)
      expect(startStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(startStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('drafts the storyboard again when the voiceover is turned on and no scene has a script', async () => {
      isSpeechReady.mockResolvedValue(true)
      editTo({ ...SAVED_BRIEF, voiceover: true })

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { ...SAVED_BRIEF, voiceover: true } })

      expect(res.status).toBe(202)
      expect(startStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(startStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID, 7)
    })

    it('keeps the storyboard when the voiceover is turned on and the script is written', async () => {
      const scripted = savedVideo({ storyboard: { scenes: [{ ...SCENES[0], narration: 'Share it.' }] } })
      isSpeechReady.mockResolvedValue(true)
      editTo({ ...SAVED_BRIEF, voiceover: true }, scripted)

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { ...SAVED_BRIEF, voiceover: true } })

      expect(res.status).toBe(200)
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('saves nothing and returns the video when nothing changed', async () => {
      editTo(SAVED_BRIEF)

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(res.status).toBe(200)
      expect(res.body.video.id).toBe(VIDEO_ID)
      expect(editBrief).toHaveBeenCalledTimes(1)
      expect(editBrief).toHaveBeenCalledWith(VIDEO_ID, 7, expect.any(Function))
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 400 with the brief error, saving nothing', async () => {
      getVideo.mockResolvedValue(savedVideo())
      parseBrief.mockResolvedValue({ error: 'The repo acme/secret is not available.' })

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { repos: ['acme/secret'] } })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'The repo acme/secret is not available.' })
      expect(editBrief).not.toHaveBeenCalled()
    })

    it('returns 422 for a voiceover without a voice to read it, saving nothing', async () => {
      isSpeechReady.mockResolvedValue(false)
      editTo({ ...SAVED_BRIEF, voiceover: true })

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { ...SAVED_BRIEF, voiceover: true } })

      expect(res.status).toBe(422)
      expect(res.body.error).toMatch(VOICE_REQUIRED_RE)
      expect(editBrief).not.toHaveBeenCalled()
    })

    it('returns 422 for a change to a narrated brief while no voice can read it', async () => {
      const narrated = { ...SAVED_BRIEF, voiceover: true }
      isSpeechReady.mockResolvedValue(false)
      editTo({ ...narrated, audience: 'sales' }, savedVideo({ brief: narrated }))

      const res = await request(app)
        .put(`/${VIDEO_ID}/brief`)
        .send({ brief: { ...narrated, audience: 'sales' } })

      expect(res.status).toBe(422)
      expect(res.body.error).toMatch(VOICE_REQUIRED_RE)
      expect(editBrief).not.toHaveBeenCalled()
    })

    it('saves an untouched narrated brief without asking for a voice', async () => {
      const narrated = { ...SAVED_BRIEF, voiceover: true }
      const scripted = savedVideo({
        brief: narrated,
        storyboard: { scenes: [{ ...SCENES[0], narration: 'Share it.' }] },
      })
      isSpeechReady.mockResolvedValue(false)
      editTo(narrated, scripted)

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: narrated })

      expect(res.status).toBe(200)
      expect(isSpeechReady).not.toHaveBeenCalled()
      expect(editBrief).toHaveBeenCalledTimes(1)
      expect(editBrief).toHaveBeenCalledWith(VIDEO_ID, 7, expect.any(Function))
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 404 for a video that is missing or owned by someone else', async () => {
      getVideo.mockResolvedValueOnce(null)

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(res.status).toBe(404)
      expect(getVideo).toHaveBeenCalledTimes(1)
      expect(getVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(parseBrief).not.toHaveBeenCalled()
    })

    it('returns 404 when the video is deleted before the brief is saved', async () => {
      getVideo.mockResolvedValue(savedVideo())
      parseBrief.mockResolvedValue({ value: SAVED_BRIEF })
      editBrief.mockResolvedValue({ status: 'not_found' })

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(res.status).toBe(404)
    })

    it('returns 409 while the storyboard is drafted', async () => {
      getVideo.mockResolvedValue(savedVideo({ stage: 'drafting' }))

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'The storyboard is still being drafted. Wait for it to finish.' })
      expect(parseBrief).not.toHaveBeenCalled()
    })

    it('returns 409 when a draft or a version started before the brief was saved', async () => {
      getVideo.mockResolvedValue(savedVideo({ stage: 'production' }))
      parseBrief.mockResolvedValue({ value: SAVED_BRIEF })
      editBrief.mockResolvedValueOnce({ status: 'conflict' }).mockResolvedValueOnce({ status: 'composing' })

      const drafting = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })
      const busy = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(drafting.status).toBe(409)
      expect(drafting.body).toEqual({ error: 'The storyboard is still being drafted. Wait for it to finish.' })
      expect(busy.status).toBe(409)
      expect(busy.body).toEqual({
        error: 'A version of the video is being made. Wait for it to finish or cancel it, then change the brief.',
      })
      expect(startStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getVideo.mockRejectedValue(new Error('boom'))

      const res = await request(app).put(`/${VIDEO_ID}/brief`).send({ brief: SAVED_BRIEF })

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to save the brief.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to save an edited video brief:', expect.any(Error))
    })
  })

  describe('DELETE /:id', () => {
    it('deletes the video, cancels its draft and returns 204', async () => {
      deleteVideo.mockResolvedValue(true)

      const res = await request(app).delete(`/${VIDEO_ID}`)

      expect(res.status).toBe(204)
      expect(deleteVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(cancelStoryboardDraft).toHaveBeenCalledTimes(1)
      expect(cancelStoryboardDraft).toHaveBeenCalledWith(VIDEO_ID)
    })

    it('stops the versions that were composing or exporting', async () => {
      versions.listActiveVersionIds.mockResolvedValue([41, 42])
      deleteVideo.mockResolvedValue(true)

      const res = await request(app).delete(`/${VIDEO_ID}`)

      expect(res.status).toBe(204)
      expect(versions.listActiveVersionIds).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(cancelVideoVersion).toHaveBeenCalledTimes(2)
      expect(cancelVideoVersion.mock.calls.map(([id]) => id)).toEqual([41, 42])
    })

    it('returns 404 for a video that is missing or not owned', async () => {
      deleteVideo.mockResolvedValue(false)

      const res = await request(app).delete(`/${VIDEO_ID}`)

      expect(res.status).toBe(404)
      expect(cancelStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      deleteVideo.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete(`/${VIDEO_ID}`)

      expect(res.status).toBe(500)
      expect(consoleError).toHaveBeenCalledTimes(1)
    })
  })

  describe('production state in the list and the detail', () => {
    it('fills status, phase, progress, latest version and thumbnail version from the versions', async () => {
      listVideoSummaries.mockResolvedValue([
        videoRow({ stage: 'production' }),
        videoRow({ id: 'other', stage: 'drafting' }),
      ])
      versions.listVersionSummaries.mockResolvedValue([
        {
          videoId: VIDEO_ID,
          version: 2,
          status: 'running',
          phase: 'rendering',
          progress: 40,
          etaSeconds: 120,
          previewReady: true,
          hasThumbnail: false,
          width: 1080,
          height: 1920,
          durationMs: null,
          queuedAt: TIMESTAMP,
          startedAt: '2026-11-02T10:03:00.000Z',
        },
        { videoId: VIDEO_ID, version: 1, status: 'ready', phase: null, progress: 100, hasThumbnail: true },
      ])

      const res = await request(app).get('/')

      expect(versions.listVersionSummaries).toHaveBeenCalledWith([VIDEO_ID, 'other'])
      expect(res.body.videos[0]).toMatchObject({
        status: 'running',
        phase: 'rendering',
        progress: 40,
        etaSeconds: 120,
        format: '9:16',
        latestVersion: 2,
        previewVersion: 2,
        thumbnailVersion: 1,
        startedAt: '2026-11-02T10:03:00.000Z',
      })
      expect(res.body.videos[1]).toMatchObject({ status: 'drafting', latestVersion: null })
    })

    it('adds the versions, their frames and the queue position to the detail', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([
        { id: 41, version: 1, status: 'queued', events: [], hasVideo: false, previewReady: false },
      ])
      versions.listFrames.mockResolvedValue([{ id: 3, versionId: 41, times: [1, 2], createdAt: TIMESTAMP }])
      versions.getQueuePosition.mockResolvedValue(2)

      const res = await request(app).get(`/${VIDEO_ID}`)

      expect(versions.listFrames).toHaveBeenCalledWith([41])
      expect(versions.getQueuePosition).toHaveBeenCalledWith(41)
      expect(res.body.video.status).toBe('queued')
      expect(res.body.video.queuePosition).toBe(2)
      expect(res.body.video.versions[0]).toMatchObject({
        version: 1,
        status: 'queued',
        frames: [{ id: 3, times: [1, 2], createdAt: TIMESTAMP }],
      })
    })

    it('has no queue position when the latest version is not queued', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([{ id: 41, version: 1, status: 'running', events: [] }])

      const res = await request(app).get(`/${VIDEO_ID}`)

      expect(res.body.video.queuePosition).toBeNull()
      expect(versions.getQueuePosition).not.toHaveBeenCalled()
    })
  })

  describe('POST /:id/messages in production', () => {
    it('creates the next version from the change request, stops nothing and wakes the runner', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.createChangeRequest.mockResolvedValue({ status: 'ok', version: 3 })

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: ' Make the title orange. ' })

      expect(res.status).toBe(202)
      expect(versions.createChangeRequest).toHaveBeenCalledTimes(1)
      expect(versions.createChangeRequest).toHaveBeenCalledWith(VIDEO_ID, 7, {
        content: 'Make the title orange.',
        attachments: [],
        instants: [],
      })
      expect(cancelVideoVersion).not.toHaveBeenCalled()
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
      expect(claimStoryboardDraft).not.toHaveBeenCalled()
    })

    it('stores each commented instant with the scene the server finds for it', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listInstantVersions.mockResolvedValue([
        { id: 41, version: 1, previewReady: true, durationMs: 30_000, storyboard: { scenes: SCENES } },
      ])
      versions.createChangeRequest.mockResolvedValue({ status: 'ok', version: 2 })

      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Bigger title here.', instants: [{ version: 1, second: 22.04 }] })

      expect(res.status).toBe(202)
      expect(versions.listInstantVersions).toHaveBeenCalledTimes(1)
      expect(versions.listInstantVersions).toHaveBeenCalledWith(VIDEO_ID)
      expect(versions.createChangeRequest).toHaveBeenCalledTimes(1)
      expect(versions.createChangeRequest).toHaveBeenCalledWith(VIDEO_ID, 7, {
        content: 'Bigger title here.',
        attachments: [],
        instants: [{ version: 1, second: 22, scene: { id: 'hook', title: 'Hook' } }],
      })
    })

    it('takes a message with only instants', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production', storyboard: { scenes: SCENES } }))
      versions.listInstantVersions.mockResolvedValue([
        { id: 41, version: 1, previewReady: true, durationMs: 30_000, storyboard: null },
      ])
      versions.createChangeRequest.mockResolvedValue({ status: 'ok', version: 2 })

      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ instants: [{ version: 1, second: 3 }] })

      expect(res.status).toBe(202)
      expect(versions.createChangeRequest).toHaveBeenCalledTimes(1)
      expect(versions.createChangeRequest).toHaveBeenCalledWith(VIDEO_ID, 7, {
        content: '',
        attachments: [],
        instants: [{ version: 1, second: 3, scene: null }],
      })
    })

    it('returns 400 for an instant past the end of its version, before anything is stored', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production', storyboard: { scenes: SCENES } }))
      versions.listInstantVersions.mockResolvedValue([
        { id: 41, version: 1, previewReady: true, durationMs: 7000, storyboard: null },
      ])

      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Here.', instants: [{ version: 1, second: 9 }] })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Version 1 lasts 7 s: 9 s is past its end.' })
      expect(versions.createChangeRequest).not.toHaveBeenCalled()
    })

    it('returns 409 for instants sent while the video is back at its storyboard, storing nothing', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'storyboard', storyboard: { scenes: SCENES } }))

      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Here.', instants: [{ version: 1, second: 2 }] })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'Only a video in production has instants to comment on.' })
      expect(versions.listInstantVersions).not.toHaveBeenCalled()
      expect(versions.createChangeRequest).not.toHaveBeenCalled()
      expect(claimStoryboardDraft).not.toHaveBeenCalled()
    })

    it('returns 400 for instants that are not a list, before the video is read', async () => {
      const res = await request(app)
        .post(`/${VIDEO_ID}/messages`)
        .send({ text: 'Here.', instants: { version: 1, second: 2 } })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Instants must be a list.' })
      expect(getVideo).not.toHaveBeenCalled()
    })

    it('keeps a change sent while a version is composed for the next version and answers with the video', async () => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production', pendingRequest: 'Make the title orange.' }))
      versions.createChangeRequest.mockResolvedValue({ status: 'pending' })

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Make the title orange.' })

      expect(res.status).toBe(202)
      expect(versions.createChangeRequest).toHaveBeenCalledTimes(1)
      expect(versions.createChangeRequest).toHaveBeenCalledWith(VIDEO_ID, 7, {
        content: 'Make the title orange.',
        attachments: [],
        instants: [],
      })
      expect(res.body.video.pendingRequest).toBe('Make the title orange.')
    })

    it.each([
      ['conflict', 409, 'The storyboard is still being drafted. Wait for it to finish.'],
      ['too_long', 422, 'The changes kept for the next version would pass 4000 characters. Shorten this one.'],
      [
        'too_many_instants',
        422,
        'The next version reads at most 10 commented instants, and these would go past that. Send them once it is ready.',
      ],
      ['not_found', 404, 'Video not found.'],
    ])('answers %s with %i', async (status, code, error) => {
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.createChangeRequest.mockResolvedValue({ status })

      const res = await request(app).post(`/${VIDEO_ID}/messages`).send({ text: 'Orange.' })

      expect(res.status).toBe(code)
      expect(res.body).toEqual({ error })
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })
  })

  describe('POST /:id/generate', () => {
    function startAgainst(video) {
      versions.startProduction.mockImplementation(async (_id, _userId, check) => {
        const error = check(video)

        return error ? { status: 'invalid', error } : { status: 'ok' }
      })
    }

    it('starts production with version 1 and wakes the runner', async () => {
      startAgainst(videoRow({ storyboard: { scenes: [] } }))
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([{ id: 41, version: 1, status: 'queued', events: [] }])
      versions.getQueuePosition.mockResolvedValue(1)

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(202)
      expect(versions.startProduction).toHaveBeenCalledTimes(1)
      expect(versions.startProduction).toHaveBeenCalledWith(VIDEO_ID, 7, expect.any(Function))
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
      expect(res.body.video).toMatchObject({ stage: 'production', status: 'queued', queuePosition: 1 })
    })

    it('returns 422 naming the scenes whose voiceover does not fit, starting nothing', async () => {
      const storyboard = {
        durationSeconds: 10,
        scenes: [
          { id: 'a1', title: 'Hook', start: 0, end: 2, narration: 'Some orders you place every single month.' },
          { id: 'b2', title: 'End', start: 2, end: 10, narration: 'Set it up once.' },
        ],
      }
      startAgainst(videoRow({ brief: { ...BRIEF, voiceover: true }, storyboard }))

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(422)
      expect(res.body).toEqual({
        error:
          'The voiceover of these scenes takes longer to say than the scene lasts: 1. Hook. Shorten their voiceover or give them more time, then generate the video.',
      })
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })

    it('judges the fit by the real length of the audio already recorded', async () => {
      const storyboard = {
        durationSeconds: 10,
        scenes: [{ id: 'a1', title: 'Hook', start: 0, end: 2, narration: 'Some orders you place every single month.' }],
      }
      const video = videoRow({ brief: { ...BRIEF, voiceover: true }, storyboard })

      startAgainst(video)
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      narrationDurations.mockReturnValue(new Map([['a1', 1950]]))

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(202)
      expect(loadRecordedVoice).toHaveBeenCalledTimes(1)
      expect(loadRecordedVoice).toHaveBeenCalledWith(VIDEO_ID)
      expect(narrationDurations).toHaveBeenCalledTimes(1)
      expect(narrationDurations).toHaveBeenCalledWith(video, RECORDED)
    })

    it('reads the recorded audio before production locks the video, never from inside the lock', async () => {
      const order = []

      loadRecordedVoice.mockImplementation(async () => {
        order.push('read')
        return RECORDED
      })
      versions.startProduction.mockImplementation(async () => {
        order.push('lock')
        return { status: 'conflict' }
      })

      await request(app).post(`/${VIDEO_ID}/generate`)

      expect(order).toEqual(['read', 'lock'])
    })

    it('returns 422 when the brief changed after the storyboard was drafted, starting nothing', async () => {
      const storyboard = { durationSeconds: 30, scenes: SCENES }
      startAgainst(
        videoRow({ brief: { ...SAVED_BRIEF, durationSeconds: 60 }, storyboardBrief: SAVED_BRIEF, storyboard })
      )

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(422)
      expect(res.body).toEqual({
        error:
          'The brief changed after this storyboard was drafted. Retry the storyboard so it follows the brief, then generate the video.',
      })
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })

    it('starts a video whose brief only changed its pace since the storyboard', async () => {
      const storyboard = { durationSeconds: 30, scenes: SCENES }
      startAgainst(videoRow({ brief: { ...SAVED_BRIEF, pace: 'fast' }, storyboardBrief: SAVED_BRIEF, storyboard }))
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([])

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(202)
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
      expect(wakeVideoRunner).toHaveBeenCalledWith()
    })

    it('starts a video whose voiceover fits every scene', async () => {
      const storyboard = {
        durationSeconds: 10,
        scenes: [{ id: 'a1', title: 'Hook', start: 0, end: 10, narration: 'Set it up once.' }],
      }
      startAgainst(videoRow({ brief: { ...BRIEF, voiceover: true }, storyboard }))
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))

      const res = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(res.status).toBe(202)
      expect(versions.startProduction).toHaveBeenCalledTimes(1)
      expect(versions.startProduction).toHaveBeenCalledWith(VIDEO_ID, 7, expect.any(Function))
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
      expect(wakeVideoRunner).toHaveBeenCalledWith()
    })

    it('returns 409 without an approved storyboard, and 404 for a missing video', async () => {
      versions.startProduction
        .mockResolvedValueOnce({ status: 'conflict' })
        .mockResolvedValueOnce({ status: 'not_found' })

      const conflict = await request(app).post(`/${VIDEO_ID}/generate`)
      const missing = await request(app).post(`/${VIDEO_ID}/generate`)

      expect(conflict.status).toBe(409)
      expect(conflict.body).toEqual({
        error: 'Only a video with an approved storyboard that is not in production can be generated.',
      })
      expect(missing.status).toBe(404)
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      versions.startProduction.mockRejectedValue(new Error('boom'))

      expect((await request(app).post(`/${VIDEO_ID}/generate`)).status).toBe(500)
    })
  })

  describe('GET /:id/scenes/:sceneId/voice', () => {
    const narrated = videoRow({ brief: { ...BRIEF, voiceover: true } })

    it('reads the stored script of the scene aloud as a WAV file', async () => {
      getVideo.mockResolvedValue(narrated)
      readSceneVoice.mockResolvedValue(Buffer.alloc(48_000))

      const res = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toBe('audio/wav')
      expect(res.headers['cache-control']).toBe('no-store')
      expect(res.body.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(res.body.readUInt32LE(24)).toBe(24_000)
      expect(res.body.length).toBe(44 + 48_000)
      expect(getVideo).toHaveBeenCalledTimes(1)
      expect(getVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(readSceneVoice).toHaveBeenCalledTimes(1)
      expect(readSceneVoice).toHaveBeenCalledWith(narrated, 'aaaa1111', { userId: 7 })
    })

    it('returns 404 for a video that is missing or owned by someone else, and for a scene with nothing to say', async () => {
      getVideo.mockResolvedValueOnce(null).mockResolvedValueOnce(narrated)
      readSceneVoice.mockResolvedValue(null)

      const missing = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)
      const silent = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)

      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ error: 'Video not found.' })
      expect(silent.status).toBe(404)
      expect(silent.body).toEqual({ error: 'This scene has no voiceover to listen to.' })
      expect(getVideo).toHaveBeenCalledTimes(2)
      expect(getVideo).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(readSceneVoice).toHaveBeenCalledTimes(1)
      expect(readSceneVoice).toHaveBeenCalledWith(narrated, 'aaaa1111', { userId: 7 })
    })

    it('returns 400 for an invalid scene id', async () => {
      const res = await request(app).get(`/${VIDEO_ID}/scenes/${'a'.repeat(65)}/voice`)

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid scene ID.' })
      expect(getVideo).not.toHaveBeenCalled()
    })

    it('returns 422 when no voice can speak', async () => {
      getVideo.mockResolvedValue(narrated)
      readSceneVoice.mockRejectedValue(new VoiceoverUnavailableError())

      const res = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)

      expect(res.status).toBe(422)
      expect(res.body.error).toMatch(/No voice is set up to read the voiceover/)
    })

    it('returns 502 with the reason of the provider, or a generic one when it gives none', async () => {
      const rejectedKey = new SpeechProviderError('401', { userMessage: 'Cartesia rejected the API key.' })
      const timedOut = new SpeechProviderError('Cartesia did not answer within 30 seconds.')

      getVideo.mockResolvedValue(narrated)
      readSceneVoice.mockRejectedValueOnce(rejectedKey).mockRejectedValueOnce(timedOut)

      const rejected = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)
      const late = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)

      expect(rejected.status).toBe(502)
      expect(rejected.body).toEqual({ error: 'Cartesia rejected the API key.' })
      expect(late.status).toBe(502)
      expect(late.body).toEqual({ error: 'The voice provider could not read the voiceover. Try again in a moment.' })
      expect(consoleError).toHaveBeenCalledTimes(2)
      expect(consoleError).toHaveBeenNthCalledWith(
        1,
        'Failed to read the voiceover of a scene with the voice provider:',
        rejectedKey
      )
      expect(consoleError).toHaveBeenNthCalledWith(
        2,
        'Failed to read the voiceover of a scene with the voice provider:',
        timedOut
      )
    })

    it('returns a generic 500 for anything else', async () => {
      const error = new Error('boom')

      getVideo.mockResolvedValue(narrated)
      readSceneVoice.mockRejectedValueOnce(error)

      const failed = await request(app).get(`/${VIDEO_ID}/scenes/aaaa1111/voice`)

      expect(failed.status).toBe(500)
      expect(failed.body).toEqual({ error: 'Failed to read the voiceover aloud.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to read the voiceover of a scene:', error)
    })
  })

  describe('POST /:id/cancel', () => {
    it('cancels the latest version and returns 200 with the detail', async () => {
      versions.cancelLatestVersion.mockResolvedValue({ status: 'cancelling', versionId: 41 })
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))

      const res = await request(app).post(`/${VIDEO_ID}/cancel`)

      expect(res.status).toBe(200)
      expect(versions.cancelLatestVersion).toHaveBeenCalledWith(VIDEO_ID, 7)
      expect(cancelVideoVersion).toHaveBeenCalledWith(41)
      expect(res.body.video.id).toBe(VIDEO_ID)
    })

    it('returns 409 when nothing is queued or running, and 404 for a missing video', async () => {
      versions.cancelLatestVersion
        .mockResolvedValueOnce({ status: 'idle' })
        .mockResolvedValueOnce({ status: 'not_found' })

      const idle = await request(app).post(`/${VIDEO_ID}/cancel`)
      const missing = await request(app).post(`/${VIDEO_ID}/cancel`)

      expect(idle.status).toBe(409)
      expect(idle.body).toEqual({ error: 'No version is queued or running.' })
      expect(missing.status).toBe(404)
      expect(cancelVideoVersion).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      versions.cancelLatestVersion.mockRejectedValue(new Error('boom'))

      expect((await request(app).post(`/${VIDEO_ID}/cancel`)).status).toBe(500)
    })
  })

  describe('POST /:id/versions/:version/retry', () => {
    it('re-queues the version and wakes the runner', async () => {
      versions.retryVersion.mockResolvedValue('ok')
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/retry`)

      expect(res.status).toBe(202)
      expect(versions.retryVersion).toHaveBeenCalledTimes(1)
      expect(versions.retryVersion).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 })
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
    })

    it('returns 409 for a version in the wrong state and 404 for a missing one', async () => {
      versions.retryVersion.mockResolvedValueOnce('conflict').mockResolvedValueOnce('not_found')

      const conflict = await request(app).post(`/${VIDEO_ID}/versions/2/retry`)
      const missing = await request(app).post(`/${VIDEO_ID}/versions/9/retry`)

      expect(conflict.status).toBe(409)
      expect(conflict.body).toEqual({
        error: 'Only a failed or cancelled version of a video in production can be retried.',
      })
      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ error: 'Version not found.' })
    })

    it('returns 400 for an invalid version and 500 when the DB fails', async () => {
      versions.retryVersion.mockRejectedValue(new Error('boom'))

      const invalid = await request(app).post(`/${VIDEO_ID}/versions/0/retry`)
      const retry = await request(app).post(`/${VIDEO_ID}/versions/2/retry`)

      expect(invalid.status).toBe(400)
      expect(invalid.body).toEqual({ error: 'Invalid version.' })
      expect(retry.status).toBe(500)
    })
  })

  describe('POST /:id/versions/:version/export', () => {
    it('queues the export of the MP4, wakes the runner and returns 202 with the detail', async () => {
      videoExports.requestExport.mockResolvedValue('ok')
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([
        {
          id: 41,
          version: 2,
          status: 'ready',
          events: [],
          hasVideo: false,
          exportStatus: 'queued',
          exportProgress: null,
          exportEtaSeconds: null,
          exportError: null,
          exportSubtitles: false,
        },
      ])

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/export`)

      expect(res.status).toBe(202)
      expect(videoExports.requestExport).toHaveBeenCalledTimes(1)
      expect(videoExports.requestExport).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 }, {})
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
      expect(res.body.video.status).toBe('ready')
      expect(res.body.video.versions[0].export).toEqual({
        status: 'queued',
        progress: null,
        etaSeconds: null,
        error: null,
        subtitles: false,
      })
    })

    it('asks for the subtitles burned in, or left out, when the request says so', async () => {
      videoExports.requestExport.mockResolvedValue('ok')
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))
      versions.listVersions.mockResolvedValue([])

      const burned = await request(app).post(`/${VIDEO_ID}/versions/2/export`).send({ subtitles: true })
      const plain = await request(app).post(`/${VIDEO_ID}/versions/2/export`).send({ subtitles: false })

      expect(burned.status).toBe(202)
      expect(plain.status).toBe(202)
      expect(videoExports.requestExport).toHaveBeenCalledTimes(2)
      expect(videoExports.requestExport).toHaveBeenNthCalledWith(
        1,
        { videoId: VIDEO_ID, userId: 7, version: 2 },
        { subtitles: true }
      )
      expect(videoExports.requestExport).toHaveBeenNthCalledWith(
        2,
        { videoId: VIDEO_ID, userId: 7, version: 2 },
        { subtitles: false }
      )
    })

    it('returns 400 when subtitles is not true or false and 422 for a version with no voiceover to subtitle', async () => {
      videoExports.requestExport.mockResolvedValueOnce('invalid')

      const invalid = await request(app).post(`/${VIDEO_ID}/versions/2/export`).send({ subtitles: 'yes' })
      const unvoiced = await request(app).post(`/${VIDEO_ID}/versions/2/export`).send({ subtitles: true })

      expect(invalid.status).toBe(400)
      expect(invalid.body).toEqual({ error: 'subtitles must be true or false.' })
      expect(unvoiced.status).toBe(422)
      expect(unvoiced.body).toEqual({ error: 'This version has no voiceover to subtitle.' })
      expect(videoExports.requestExport).toHaveBeenCalledTimes(1)
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })

    it('returns 404 when the video is deleted before its detail is read', async () => {
      videoExports.requestExport.mockResolvedValue('ok')
      getVideo.mockResolvedValue(null)

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/export`)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Video not found.' })
    })

    it('returns 409 for a version that is not ready, 404 for a missing one and 500 when the DB fails', async () => {
      videoExports.requestExport
        .mockResolvedValueOnce('conflict')
        .mockResolvedValueOnce('not_found')
        .mockRejectedValueOnce(new Error('boom'))

      const conflict = await request(app).post(`/${VIDEO_ID}/versions/2/export`)
      const missing = await request(app).post(`/${VIDEO_ID}/versions/9/export`)
      const failing = await request(app).post(`/${VIDEO_ID}/versions/2/export`)

      expect(conflict.status).toBe(409)
      expect(conflict.body).toEqual({ error: 'Only a version that is ready can be exported.' })
      expect(missing.status).toBe(404)
      expect(failing.status).toBe(500)
      expect(failing.body).toEqual({ error: 'Failed to export the MP4.' })
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })
  })

  describe('POST /:id/versions/:version/export/cancel', () => {
    it.each(['cancelled', 'cancelling'])('stops an export that is %s and returns 200 with the detail', async status => {
      videoExports.cancelExport.mockResolvedValue({ status, versionId: 41 })
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/export/cancel`)

      expect(res.status).toBe(200)
      expect(videoExports.cancelExport).toHaveBeenCalledTimes(1)
      expect(videoExports.cancelExport).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 })
      expect(cancelVideoVersion).toHaveBeenCalledTimes(1)
      expect(cancelVideoVersion).toHaveBeenCalledWith(41)
      expect(res.body.video.id).toBe(VIDEO_ID)
    })

    it('returns 409 without an export to stop, 404 for a missing version and 500 when the DB fails', async () => {
      videoExports.cancelExport
        .mockResolvedValueOnce({ status: 'idle' })
        .mockResolvedValueOnce({ status: 'not_found' })
        .mockRejectedValueOnce(new Error('boom'))

      const idle = await request(app).post(`/${VIDEO_ID}/versions/2/export/cancel`)
      const missing = await request(app).post(`/${VIDEO_ID}/versions/9/export/cancel`)
      const failing = await request(app).post(`/${VIDEO_ID}/versions/2/export/cancel`)

      expect(idle.status).toBe(409)
      expect(idle.body).toEqual({ error: 'This version has no MP4 export queued or running.' })
      expect(missing.status).toBe(404)
      expect(failing.status).toBe(500)
      expect(cancelVideoVersion).not.toHaveBeenCalled()
    })
  })

  describe('GET /:id/versions/:version/preview', () => {
    it('returns the preview bundle of a version whose preview is ready', async () => {
      versions.getOwnedVersion.mockResolvedValue({ id: 41, previewReady: true })
      files.readProjectFiles.mockResolvedValue(exampleProjectFixture.files)
      files.loadVideoAssets.mockResolvedValue(exampleProjectFixture.assets)

      const res = await request(app).get(`/${VIDEO_ID}/versions/1/preview`)

      expect(res.status).toBe(200)
      expect(versions.getOwnedVersion).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 1 })
      expect(files.readProjectFiles).toHaveBeenCalledWith(41)
      expect(files.loadVideoAssets).toHaveBeenCalledWith(VIDEO_ID)
      expect(res.body.html).toContain('window.__MODE__ = "preview"')
      expect(res.body.html).not.toContain('window.__VOICE__ = ')
    })

    it('plays the voiceover recorded for the version in its preview, as in its MP4', async () => {
      versions.getOwnedVersion.mockResolvedValue({ id: 41, previewReady: true })
      files.readProjectFiles.mockResolvedValue(exampleProjectFixture.files)
      files.loadVideoAssets.mockResolvedValue(exampleProjectFixture.assets)
      loadVersionVoiceover.mockResolvedValue([{ sceneId: 'aaaa1111', pcm: Buffer.alloc(4), durationMs: 2400 }])

      const res = await request(app).get(`/${VIDEO_ID}/versions/1/preview`)

      expect(res.status).toBe(200)
      expect(loadVersionVoiceover).toHaveBeenCalledTimes(1)
      expect(loadVersionVoiceover).toHaveBeenCalledWith(41, VIDEO_ID)
      expect(res.body.html).toContain('window.__VOICE__ = {"sampleRate":24000,"clips":{"aaaa1111"')
    })

    it('returns 409 until the preview is ready and 404 for a missing version', async () => {
      versions.getOwnedVersion.mockResolvedValueOnce({ id: 41, previewReady: false }).mockResolvedValueOnce(null)

      const early = await request(app).get(`/${VIDEO_ID}/versions/1/preview`)
      const missing = await request(app).get(`/${VIDEO_ID}/versions/9/preview`)

      expect(early.status).toBe(409)
      expect(missing.status).toBe(404)
      expect(files.readProjectFiles).not.toHaveBeenCalled()
    })

    it('returns 422 when the stored files no longer bundle and 500 when the DB fails', async () => {
      versions.getOwnedVersion.mockResolvedValue({ id: 41, previewReady: true })
      files.readProjectFiles.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('boom'))
      files.loadVideoAssets.mockResolvedValue({})

      const broken = await request(app).get(`/${VIDEO_ID}/versions/1/preview`)
      const failing = await request(app).get(`/${VIDEO_ID}/versions/1/preview`)

      expect(broken.status).toBe(422)
      expect(broken.body.error).toContain('project.json is missing')
      expect(failing.status).toBe(500)
    })
  })

  describe('GET /:id/versions/:version/video', () => {
    const MP4 = Buffer.from('0123456789')

    it('downloads the MP4 as an attachment named after the title', async () => {
      versions.getVersionMedia.mockResolvedValue({ title: 'Reports: one click', data: MP4 })

      const res = await request(app).get(`/${VIDEO_ID}/versions/2/video`).buffer(true)

      expect(res.status).toBe(200)
      expect(versions.getVersionMedia).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2, kind: 'video' })
      expect(res.headers['content-type']).toBe('video/mp4')
      expect(res.headers['content-disposition']).toBe('attachment; filename="Reports one click v2.mp4"')
      expect(res.headers['accept-ranges']).toBe('bytes')
      expect(Buffer.from(res.body).equals(MP4)).toBe(true)
    })

    it('serves byte ranges', async () => {
      versions.getVersionMedia.mockResolvedValue({ title: 'Reports', data: MP4 })

      const head = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=0-3').buffer(true)
      const open = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=6-').buffer(true)
      const suffix = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=-2').buffer(true)
      const outside = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=20-30')
      const emptySuffix = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=-0')
      const ignored = await request(app).get(`/${VIDEO_ID}/versions/2/video`).set('Range', 'bytes=-').buffer(true)

      expect(head.status).toBe(206)
      expect(head.headers['content-range']).toBe('bytes 0-3/10')
      expect(Buffer.from(head.body).toString()).toBe('0123')
      expect(Buffer.from(open.body).toString()).toBe('6789')
      expect(suffix.headers['content-range']).toBe('bytes 8-9/10')
      expect(outside.status).toBe(416)
      expect(outside.headers['content-range']).toBe('bytes */10')
      expect(emptySuffix.status).toBe(416)
      expect(ignored.status).toBe(200)
    })

    it('returns 404 when the version has no MP4 and 500 when the DB fails', async () => {
      versions.getVersionMedia.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).get(`/${VIDEO_ID}/versions/2/video`)).status).toBe(404)
      expect((await request(app).get(`/${VIDEO_ID}/versions/2/video`)).status).toBe(500)
    })

    it('falls back to a generic name when the title has nothing usable', async () => {
      versions.getVersionMedia.mockResolvedValue({ title: '///', data: MP4 })

      const res = await request(app).get(`/${VIDEO_ID}/versions/1/video`)

      expect(res.headers['content-disposition']).toBe('attachment; filename="video v1.mp4"')
    })
  })

  describe('GET /:id/versions/:version/subtitles', () => {
    const script = [
      { sceneId: 'aaaa1111', key: 'k1', text: 'Returns, sorted.', durationMs: 1500, from: 0.4, to: 1.9 },
      { sceneId: 'cccc3333', key: 'k2', text: 'Set it up once.', durationMs: 1250, from: 8, to: 9.25 },
    ]

    it('downloads the subtitles of the voiceover as a SubRip file named after the title', async () => {
      versions.getOwnedVersionVoiceover.mockResolvedValue({ title: 'Reports: one click', voiceover: script })

      const res = await request(app).get(`/${VIDEO_ID}/versions/2/subtitles`)

      expect(res.status).toBe(200)
      expect(versions.getOwnedVersionVoiceover).toHaveBeenCalledTimes(1)
      expect(versions.getOwnedVersionVoiceover).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 })
      expect(res.headers['content-type']).toBe('application/x-subrip; charset=utf-8')
      expect(res.headers['content-disposition']).toBe('attachment; filename="Reports one click v2.srt"')
      expect(res.text).toBe(
        '1\n00:00:00,400 --> 00:00:01,900\nReturns, sorted.\n\n2\n00:00:08,000 --> 00:00:09,250\nSet it up once.\n'
      )
    })

    it('returns 404 for a version that is not ready or not owned, or has no voiceover placed', async () => {
      versions.getOwnedVersionVoiceover
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ title: 'Reports', voiceover: null })
        .mockResolvedValueOnce({ title: 'Reports', voiceover: [{ sceneId: 'aaaa1111', text: 'Hi.' }] })

      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await request(app).get(`/${VIDEO_ID}/versions/2/subtitles`)

        expect(res.status).toBe(404)
        expect(res.body).toEqual({ error: 'This version has no voiceover to subtitle.' })
      }
      expect(versions.getOwnedVersionVoiceover).toHaveBeenCalledTimes(3)
    })

    it('returns 500 when the DB fails', async () => {
      const error = new Error('boom')

      versions.getOwnedVersionVoiceover.mockRejectedValue(error)

      const res = await request(app).get(`/${VIDEO_ID}/versions/2/subtitles`)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to send the subtitles.' })
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to send the subtitles of a version:', error)
    })
  })

  describe('GET /:id/versions/:version/thumbnail and /:id/frames/:frameId', () => {
    it('serves the thumbnail as a JPEG', async () => {
      versions.getVersionMedia.mockResolvedValue({ title: 'Reports', data: Buffer.from('jpg') })

      const res = await request(app).get(`/${VIDEO_ID}/versions/1/thumbnail`)

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toBe('image/jpeg')
      expect(versions.getVersionMedia).toHaveBeenCalledWith({
        videoId: VIDEO_ID,
        userId: 7,
        version: 1,
        kind: 'thumbnail',
      })
    })

    it('serves a frame contact sheet as a PNG', async () => {
      files.getFrameImage.mockResolvedValue(Buffer.from('png'))

      const res = await request(app).get(`/${VIDEO_ID}/frames/17`)

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toBe('image/png')
      expect(files.getFrameImage).toHaveBeenCalledWith(VIDEO_ID, 7, 17)
    })

    it('answers 404, 400 and 500 for missing, invalid and failing reads', async () => {
      versions.getVersionMedia.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('boom'))
      files.getFrameImage.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).get(`/${VIDEO_ID}/versions/1/thumbnail`)).status).toBe(404)
      expect((await request(app).get(`/${VIDEO_ID}/versions/1/thumbnail`)).status).toBe(500)
      expect((await request(app).get(`/${VIDEO_ID}/frames/17`)).status).toBe(404)
      expect((await request(app).get(`/${VIDEO_ID}/frames/17`)).status).toBe(500)
      expect((await request(app).get(`/${VIDEO_ID}/frames/abc`)).status).toBe(400)
    })
  })

  describe('POST /:id/versions/:version/share', () => {
    it('returns the public URL of the MP4', async () => {
      versions.getOwnedVersion.mockResolvedValue({ id: 41, previewReady: true })
      createOrRefreshVideoShare.mockResolvedValue('a'.repeat(32))

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/share`)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ url: `/api/share/videos/${'a'.repeat(32)}` })
      expect(createOrRefreshVideoShare).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 })
    })

    it('exports the MP4 first when it is missing and says so instead of a link', async () => {
      versions.getOwnedVersion.mockResolvedValue({ id: 41, previewReady: true })
      createOrRefreshVideoShare.mockResolvedValue(null)
      videoExports.requestExport.mockResolvedValue('ok')
      getVideo.mockResolvedValue(videoRow({ stage: 'production' }))

      const res = await request(app).post(`/${VIDEO_ID}/versions/2/share`)

      expect(res.status).toBe(202)
      expect(res.body).toMatchObject({ url: null, exporting: true, video: { id: VIDEO_ID } })
      expect(videoExports.requestExport).toHaveBeenCalledTimes(1)
      expect(videoExports.requestExport).toHaveBeenCalledWith({ videoId: VIDEO_ID, userId: 7, version: 2 }, {})
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
    })

    it('returns 409 for a version that cannot be exported, 404 for a missing one and 500 when the DB fails', async () => {
      versions.getOwnedVersion
        .mockResolvedValueOnce({ id: 41 })
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('boom'))
      createOrRefreshVideoShare.mockResolvedValue(null)
      videoExports.requestExport.mockResolvedValue('conflict')

      expect((await request(app).post(`/${VIDEO_ID}/versions/2/share`)).status).toBe(409)
      expect((await request(app).post(`/${VIDEO_ID}/versions/9/share`)).status).toBe(404)
      expect((await request(app).post(`/${VIDEO_ID}/versions/2/share`)).status).toBe(500)
    })
  })

  describe('POST /:id/variants', () => {
    it('creates a sibling video from the request and returns 201 with its detail', async () => {
      const variantId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
      versions.createVariant.mockResolvedValue({ status: 'ok', id: variantId })
      getVideo.mockResolvedValue(videoRow({ id: variantId, stage: 'production', parentVideoId: VIDEO_ID }))

      const res = await request(app).post(`/${VIDEO_ID}/variants`).send({ request: ' Brand it for Lounge. ' })

      expect(res.status).toBe(201)
      expect(versions.createVariant).toHaveBeenCalledWith(VIDEO_ID, 7, 'Brand it for Lounge.')
      expect(getVideo).toHaveBeenCalledWith(variantId, 7)
      expect(res.body.video).toMatchObject({ id: variantId, parentVideoId: VIDEO_ID })
      expect(wakeVideoRunner).toHaveBeenCalledTimes(1)
    })

    it('validates the request', async () => {
      const res = await request(app).post(`/${VIDEO_ID}/variants`).send({ request: '' })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Write a request.' })
      expect(versions.createVariant).not.toHaveBeenCalled()
    })

    it('returns 409 for a source back at its storyboard after a change to the brief', async () => {
      versions.createVariant.mockResolvedValue({ status: 'invalid' })

      const res = await request(app).post(`/${VIDEO_ID}/variants`).send({ request: 'For Lounge.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({
        error:
          'The video is back at its storyboard after a change to the brief. Generate it again, then start a variant from it.',
      })
      expect(wakeVideoRunner).not.toHaveBeenCalled()
    })

    it('returns 409 without a previewed version, 404 for a missing video and 500 when the DB fails', async () => {
      versions.createVariant
        .mockResolvedValueOnce({ status: 'conflict' })
        .mockResolvedValueOnce({ status: 'not_found' })
        .mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).post(`/${VIDEO_ID}/variants`).send({ request: 'x' })).status).toBe(409)
      expect((await request(app).post(`/${VIDEO_ID}/variants`).send({ request: 'x' })).status).toBe(404)
      expect((await request(app).post(`/${VIDEO_ID}/variants`).send({ request: 'x' })).status).toBe(500)
    })
  })
})
