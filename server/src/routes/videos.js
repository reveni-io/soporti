import { Router } from 'express'
import {
  claimStoryboardDraft,
  createVideo,
  deleteVideo,
  editBrief,
  editStoryboard,
  getVideo,
  listVideoSummaries,
} from '../db/videos.js'
import {
  cancelLatestVersion,
  createChangeRequest,
  createVariant,
  getOwnedVersion,
  getOwnedVersionVoiceover,
  getQueuePosition,
  getVersionMedia,
  listActiveVersionIds,
  listFrames,
  listVersionSummaries,
  listVersions,
  retryVersion,
  startProduction,
} from '../db/video-versions.js'
import { cancelExport, requestExport } from '../db/video-exports.js'
import { getFrameImage, loadVideoAssets, readProjectFiles } from '../db/video-files.js'
import { createOrRefreshVideoShare } from '../db/video-shares.js'
import { toVideoDetail, toVideoSummary } from '../db/video-render.js'
import { briefImageIds, briefTitle, parseAttachments, parseBrief, parseIdea } from '../video/brief.js'
import { listBriefChanges, listStoryboardBriefChanges, redraftsStoryboard } from '../video/brief-changes.js'
import { suggestBrief } from '../video/brief-suggestion.js'
import { parseInstants, resolveInstants } from '../video/instants.js'
import { listStoryToolNames } from '../video/task-tools.js'
import { cancelStoryboardDraft, startStoryboardDraft } from '../video/storyboard.js'
import { applyStoryboardEdit, parseStoryboardEdit } from '../video/scenes.js'
import { findLongNarrations, isNarrated } from '../video/narration.js'
import { describeUnfitNarrations } from '../video/storyboard-notices.js'
import {
  VoiceoverUnavailableError,
  loadNarrationDurations,
  loadRecordedVoice,
  narrationDurations,
  readSceneVoice,
} from '../video/voiceover.js'
import { loadVersionVoiceover } from '../video/version-voiceover.js'
import { buildSubtitles, hasSubtitles } from '../video/subtitles.js'
import { isSpeechReady } from '../voice/client.js'
import { pcmToWav } from '../voice/wav.js'
import { SpeechProviderError } from '../voice/speech-error.js'
import { cancelVideoVersion, wakeVideoRunner } from '../video/runner.js'
import { bundleProject } from '../video/bundle.js'
import { loadKit } from '../video/kit.js'
import { sendMp4 } from '../video/mp4-response.js'
import { VideoProjectError } from '../video/project-error.js'
import {
  SPEECH_SAMPLE_RATE,
  UUID_RE,
  VIDEO_RESULT_COMPOSING,
  VIDEO_RESULT_CONFLICT,
  VIDEO_MAX_VERSION_INSTANTS,
  VIDEO_MESSAGE_MAX_LENGTH,
  VIDEO_RESULT_IDLE,
  VIDEO_RESULT_INVALID,
  VIDEO_RESULT_NOT_FOUND,
  VIDEO_RESULT_TOO_LONG,
  VIDEO_RESULT_TOO_MANY_INSTANTS,
  VIDEO_STAGE_DRAFTING,
  VIDEO_STAGE_PRODUCTION,
  VIDEO_STAGE_STORYBOARD,
  VIDEO_STATUS_QUEUED,
} from '../constants.js'

const POSITIVE_INT_RE = /^[1-9]\d{0,8}$/
const SCENE_ID_RE = /^[\w-]{1,64}$/
const UNSAFE_FILENAME_RE = /[\\/:*?"<>|\p{Cc}]+/gu
const WHITESPACE_RE = /\s+/g
const DEFAULT_FILENAME = 'video'

const NOT_FOUND_ERROR = 'Video not found.'
const VOICE_PROVIDER_FAILED_ERROR = 'The voice provider could not read the voiceover. Try again in a moment.'
const NO_SUBTITLES_ERROR = 'This version has no voiceover to subtitle.'
const MP4_EXTENSION = 'mp4'
const SUBTITLES_EXTENSION = 'srt'
const SUBTITLES_MIME_TYPE = 'application/x-subrip'
const VERSION_NOT_FOUND_ERROR = 'Version not found.'
const DRAFTING_CONFLICT_ERROR = 'The storyboard is still being drafted. Wait for it to finish.'
const PRODUCTION_STORYBOARD_ERROR = 'The video is already in production: its storyboard cannot be drafted again.'
const GENERATE_CONFLICT_ERROR = 'Only a video with an approved storyboard that is not in production can be generated.'
const IDLE_ERROR = 'No version is queued or running.'
const BRIEF_COMPOSING_ERROR =
  'A version of the video is being made. Wait for it to finish or cancel it, then change the brief.'
const VARIANT_STAGE_ERROR =
  'The video is back at its storyboard after a change to the brief. Generate it again, then start a variant from it.'
const STALE_STORYBOARD_ERROR =
  'The brief changed after this storyboard was drafted. Retry the storyboard so it follows the brief, then generate the video.'
const VOICEOVER_UNAVAILABLE_ERROR =
  'A voiceover needs a voice to read it. Ask an admin to set up a voice provider in /admin → Voice, or turn the voiceover off.'
const RETRY_CONFLICT_ERROR = 'Only a failed or cancelled version of a video in production can be retried.'
const EXPORT_CONFLICT_ERROR = 'Only a version that is ready can be exported.'
const SUBTITLES_FLAG_ERROR = 'subtitles must be true or false.'
const EXPORT_IDLE_ERROR = 'This version has no MP4 export queued or running.'
const INSTANTS_STAGE_ERROR = 'Only a video in production has instants to comment on.'
const INSTANTS_FULL_ERROR = `The next version reads at most ${VIDEO_MAX_VERSION_INSTANTS} commented instants, and these would go past that. Send them once it is ready.`
const KEPT_TOO_LONG_ERROR = `The changes kept for the next version would pass ${VIDEO_MESSAGE_MAX_LENGTH} characters. Shorten this one.`

const EDIT_CONFLICTS = {
  [VIDEO_STAGE_DRAFTING]: DRAFTING_CONFLICT_ERROR,
  [VIDEO_STAGE_STORYBOARD]: 'The video has no storyboard to edit yet.',
  [VIDEO_STAGE_PRODUCTION]: 'The video is already in production: its storyboard can no longer be edited.',
}

const STAGE_CONFLICTS = {
  messages: { [VIDEO_STAGE_DRAFTING]: DRAFTING_CONFLICT_ERROR },
  storyboard: {
    [VIDEO_STAGE_DRAFTING]: DRAFTING_CONFLICT_ERROR,
    [VIDEO_STAGE_PRODUCTION]: PRODUCTION_STORYBOARD_ERROR,
  },
}

const router = Router()

function parseText(value, noun) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return { error: `Write a ${noun}.` }
  if (text.length > VIDEO_MESSAGE_MAX_LENGTH) {
    return { error: `The ${noun} is too long (max ${VIDEO_MESSAGE_MAX_LENGTH} characters).` }
  }

  return { value: text }
}

function versionTarget(req) {
  return { videoId: req.params.id, userId: req.user.id, version: Number(req.params.version) }
}

function groupByVideo(rows) {
  const groups = new Map()
  for (const row of rows) groups.set(row.videoId, [...(groups.get(row.videoId) ?? []), row])

  return groups
}

async function loadDetail(id, userId) {
  const video = await getVideo(id, userId)
  if (!video) return null

  const versions = await listVersions(id)
  const frames = await listFrames(versions.map(version => version.id))
  const [latest] = versions
  const queuePosition = latest?.status === VIDEO_STATUS_QUEUED ? await getQueuePosition(latest.id) : null
  const durations = await loadNarrationDurations(video)

  return toVideoDetail(video, { versions, frames, queuePosition, narrationDurations: durations })
}

async function sendDetail(res, status, id, userId) {
  const video = await loadDetail(id, userId)
  if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })

  res.status(status).json({ video })
}

function isBlankText(text) {
  return text === undefined || text === null || (typeof text === 'string' && text.trim() === '')
}

async function parseMessage(body, userId) {
  const instants = parseInstants(body?.instants)

  if (instants.error) return instants

  const attachments = await parseAttachments(body?.attachments, { userId })

  if (attachments.error) return attachments

  const extras = { attachments: attachments.value, instants: instants.value }
  const hasExtras = extras.attachments.length > 0 || extras.instants.length > 0

  if (hasExtras && isBlankText(body?.text)) return { value: { content: '', ...extras } }

  const text = parseText(body?.text, 'message')
  if (text.error) return text

  return { value: { content: text.value, ...extras } }
}

async function redraftStoryboard(req, res, { video, action, message = null }) {
  const userId = req.user.id

  const conflict = STAGE_CONFLICTS[action][video.stage]
  if (conflict) return res.status(409).json({ error: conflict })
  if (!(await claimStoryboardDraft(video.id, userId, { message }))) {
    return res.status(409).json({ error: DRAFTING_CONFLICT_ERROR })
  }

  startStoryboardDraft(video.id, userId)
  await sendDetail(res, 202, video.id, userId)
}

function editedTitle({ value, sourceTitle }) {
  return sourceTitle ? briefTitle(value, sourceTitle) : null
}

function planBriefEdit(brief, title) {
  return video => {
    const changes = listBriefChanges(video.brief, brief)

    if (changes.length === 0) return null

    return { brief, title, redraft: redraftsStoryboard(changes, { brief, storyboard: video.storyboard }) }
  }
}

async function lacksVoiceForEdit(saved, edited) {
  if (!edited.voiceover || listBriefChanges(saved, edited).length === 0) return false

  return !(await isSpeechReady())
}

async function saveEditedBrief(req, res, video) {
  const userId = req.user.id

  const brief = await parseBrief(req.body?.brief, userId, {
    keptImageIds: new Set(briefImageIds(video.brief)),
    keptRepos: new Set(video.brief.repos),
    savedBrief: video.brief,
  })
  if (brief.error) return res.status(400).json({ error: brief.error })
  if (await lacksVoiceForEdit(video.brief, brief.value))
    return res.status(422).json({ error: VOICEOVER_UNAVAILABLE_ERROR })

  const result = await editBrief(video.id, userId, planBriefEdit(brief.value, editedTitle(brief)))
  if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
  if (result.status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: DRAFTING_CONFLICT_ERROR })
  if (result.status === VIDEO_RESULT_COMPOSING) return res.status(409).json({ error: BRIEF_COMPOSING_ERROR })
  if (!result.redraft) return sendDetail(res, 200, video.id, userId)

  startStoryboardDraft(video.id, userId)
  await sendDetail(res, 202, video.id, userId)
}

function staleStoryboardError(video) {
  if (!redraftsStoryboard(listStoryboardBriefChanges(video), video)) return null

  return STALE_STORYBOARD_ERROR
}

function generateError(video, recorded) {
  return staleStoryboardError(video) ?? longNarrationError(video, recorded)
}

function longNarrationError(video, recorded) {
  if (!isNarrated(video.brief)) return null

  const long = findLongNarrations(video.storyboard.scenes, narrationDurations(video, recorded))

  if (long.length === 0) return null

  return describeUnfitNarrations(long)
}

async function requestChange(req, res, message) {
  const { id } = req.params

  const result = await createChangeRequest(id, req.user.id, message)
  if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
  if (result.status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: DRAFTING_CONFLICT_ERROR })
  if (result.status === VIDEO_RESULT_TOO_LONG) return res.status(422).json({ error: KEPT_TOO_LONG_ERROR })
  if (result.status === VIDEO_RESULT_TOO_MANY_INSTANTS) return res.status(422).json({ error: INSTANTS_FULL_ERROR })

  wakeVideoRunner()
  await sendDetail(res, 202, id, req.user.id)
}

function parseExportOptions(body) {
  const subtitles = body?.subtitles

  if (subtitles === undefined) return { value: {} }
  if (typeof subtitles !== 'boolean') return { error: SUBTITLES_FLAG_ERROR }

  return { value: { subtitles } }
}

async function queueExport(req, res, { options = {}, body = {} } = {}) {
  const status = await requestExport(versionTarget(req), options)

  if (status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: VERSION_NOT_FOUND_ERROR })
  if (status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: EXPORT_CONFLICT_ERROR })
  if (status === VIDEO_RESULT_INVALID) return res.status(422).json({ error: NO_SUBTITLES_ERROR })

  wakeVideoRunner()

  const video = await loadDetail(req.params.id, req.user.id)

  if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })

  res.status(202).json({ ...body, video })
}

function downloadName(title, version, extension = MP4_EXTENSION) {
  const base = title.replace(UNSAFE_FILENAME_RE, ' ').replace(WHITESPACE_RE, ' ').trim() || DEFAULT_FILENAME

  return `${base} v${version}.${extension}`
}

async function sendPreview(req, res) {
  const target = versionTarget(req)
  const version = await getOwnedVersion(target)
  if (!version) return res.status(404).json({ error: VERSION_NOT_FOUND_ERROR })
  if (!version.previewReady) return res.status(409).json({ error: 'The preview of this version is not ready yet.' })

  const [files, assets, voiceover] = await Promise.all([
    readProjectFiles(version.id),
    loadVideoAssets(target.videoId),
    loadVersionVoiceover(version.id, target.videoId),
  ])
  const { html } = bundleProject({ files, assets, kit: loadKit(), mode: 'preview', voiceover })

  res.json({ html })
}

router.param('id', (req, res, next, id) => {
  if (!UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid video ID.' })

  next()
})

router.param('version', (req, res, next, version) => {
  if (!POSITIVE_INT_RE.test(version)) return res.status(400).json({ error: 'Invalid version.' })

  next()
})

router.param('sceneId', (req, res, next, sceneId) => {
  if (!SCENE_ID_RE.test(sceneId)) return res.status(400).json({ error: 'Invalid scene ID.' })

  next()
})

router.param('frameId', (req, res, next, frameId) => {
  if (!POSITIVE_INT_RE.test(frameId)) return res.status(400).json({ error: 'Invalid frame ID.' })

  next()
})

router.get('/', async (req, res) => {
  try {
    const videos = await listVideoSummaries(req.user.id)
    const versions = groupByVideo(await listVersionSummaries(videos.map(video => video.id)))
    res.json({ videos: videos.map(video => toVideoSummary(video, versions.get(video.id))) })
  } catch (err) {
    console.error('Failed to list videos:', err)
    res.status(500).json({ error: 'Failed to load your videos.' })
  }
})

router.get('/story-tools', async (req, res) => {
  try {
    res.json({ storyTools: await listStoryToolNames() })
  } catch (err) {
    console.error('Failed to list the task tools for videos:', err)
    res.status(500).json({ error: 'Failed to list the task tools.' })
  }
})

router.post('/brief-suggestion', async (req, res) => {
  const idea = parseIdea(req.body?.idea)

  if (idea.error) return res.status(400).json({ error: idea.error })

  const controller = new AbortController()

  res.on('close', () => controller.abort())

  try {
    res.json(await suggestBrief(idea.value, { userId: req.user.id, signal: controller.signal }))
  } catch (err) {
    console.error('Failed to fill in a video brief:', err)
    res.status(500).json({ error: 'Failed to fill in the brief.' })
  }
})

router.post('/', async (req, res) => {
  const userId = req.user.id

  try {
    const brief = await parseBrief(req.body?.brief, userId)
    if (brief.error) return res.status(400).json({ error: brief.error })
    if (brief.value.voiceover && !(await isSpeechReady())) {
      return res.status(422).json({ error: VOICEOVER_UNAVAILABLE_ERROR })
    }

    const id = await createVideo(userId, { title: briefTitle(brief.value, brief.sourceTitle), brief: brief.value })

    startStoryboardDraft(id, userId)
    await sendDetail(res, 201, id, userId)
  } catch (err) {
    console.error('Failed to create a video:', err)
    res.status(500).json({ error: 'Failed to create the video.' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    await sendDetail(res, 200, req.params.id, req.user.id)
  } catch (err) {
    console.error('Failed to load a video:', err)
    res.status(500).json({ error: 'Failed to load the video.' })
  }
})

router.post('/:id/messages', async (req, res) => {
  try {
    const message = await parseMessage(req.body, req.user.id)
    if (message.error) return res.status(400).json({ error: message.error })

    const video = await getVideo(req.params.id, req.user.id)
    if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (message.value.instants.length > 0 && video.stage !== VIDEO_STAGE_PRODUCTION) {
      return res.status(409).json({ error: INSTANTS_STAGE_ERROR })
    }

    const instants = await resolveInstants(video, message.value.instants)

    if (instants.error) return res.status(400).json({ error: instants.error })

    const resolved = { ...message.value, instants: instants.value }

    if (video.stage === VIDEO_STAGE_PRODUCTION) return await requestChange(req, res, resolved)

    await redraftStoryboard(req, res, { video, action: 'messages', message: resolved })
  } catch (err) {
    console.error('Failed to send a video message:', err)
    res.status(500).json({ error: 'Failed to send the message.' })
  }
})

router.post('/:id/storyboard', async (req, res) => {
  try {
    const video = await getVideo(req.params.id, req.user.id)
    if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })

    await redraftStoryboard(req, res, { video, action: 'storyboard' })
  } catch (err) {
    console.error('Failed to draft a storyboard again:', err)
    res.status(500).json({ error: 'Failed to draft the storyboard again.' })
  }
})

router.put('/:id/storyboard', async (req, res) => {
  const edit = parseStoryboardEdit(req.body)

  if (edit.error) return res.status(400).json({ error: edit.error })

  try {
    const result = await editStoryboard(req.params.id, req.user.id, storyboard => {
      return applyStoryboardEdit(storyboard, edit.value)
    })

    if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (result.status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: EDIT_CONFLICTS[result.stage] })
    if (result.status === VIDEO_RESULT_INVALID) return res.status(400).json({ error: result.error })

    await sendDetail(res, 200, req.params.id, req.user.id)
  } catch (err) {
    console.error('Failed to save an edited storyboard:', err)
    res.status(500).json({ error: 'Failed to save the storyboard.' })
  }
})

router.get('/:id/scenes/:sceneId/voice', async (req, res) => {
  try {
    const video = await getVideo(req.params.id, req.user.id)

    if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })

    const pcm = await readSceneVoice(video, req.params.sceneId, { userId: req.user.id })

    if (!pcm) return res.status(404).json({ error: 'This scene has no voiceover to listen to.' })

    res.set('Cache-Control', 'no-store').type('audio/wav').send(pcmToWav(pcm, SPEECH_SAMPLE_RATE))
  } catch (err) {
    if (err instanceof VoiceoverUnavailableError) return res.status(422).json({ error: err.message })
    if (err instanceof SpeechProviderError) {
      console.error('Failed to read the voiceover of a scene with the voice provider:', err)
      return res.status(502).json({ error: err.userMessage ?? VOICE_PROVIDER_FAILED_ERROR })
    }

    console.error('Failed to read the voiceover of a scene:', err)
    res.status(500).json({ error: 'Failed to read the voiceover aloud.' })
  }
})

router.put('/:id/brief', async (req, res) => {
  try {
    const video = await getVideo(req.params.id, req.user.id)
    if (!video) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (video.stage === VIDEO_STAGE_DRAFTING) return res.status(409).json({ error: DRAFTING_CONFLICT_ERROR })

    await saveEditedBrief(req, res, video)
  } catch (err) {
    console.error('Failed to save an edited video brief:', err)
    res.status(500).json({ error: 'Failed to save the brief.' })
  }
})

router.post('/:id/generate', async (req, res) => {
  const { id } = req.params

  try {
    const recorded = await loadRecordedVoice(id)
    const result = await startProduction(id, req.user.id, video => generateError(video, recorded))

    if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (result.status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: GENERATE_CONFLICT_ERROR })
    if (result.status === VIDEO_RESULT_INVALID) return res.status(422).json({ error: result.error })

    wakeVideoRunner()
    await sendDetail(res, 202, id, req.user.id)
  } catch (err) {
    console.error('Failed to generate a video:', err)
    res.status(500).json({ error: 'Failed to start generating the video.' })
  }
})

router.post('/:id/cancel', async (req, res) => {
  const { id } = req.params

  try {
    const result = await cancelLatestVersion(id, req.user.id)
    if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (result.status === VIDEO_RESULT_IDLE) return res.status(409).json({ error: IDLE_ERROR })

    cancelVideoVersion(result.versionId)
    await sendDetail(res, 200, id, req.user.id)
  } catch (err) {
    console.error('Failed to cancel a video version:', err)
    res.status(500).json({ error: 'Failed to cancel the version.' })
  }
})

router.post('/:id/versions/:version/retry', async (req, res) => {
  try {
    const status = await retryVersion(versionTarget(req))

    if (status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: VERSION_NOT_FOUND_ERROR })
    if (status === VIDEO_RESULT_CONFLICT) return res.status(409).json({ error: RETRY_CONFLICT_ERROR })

    wakeVideoRunner()
    await sendDetail(res, 202, req.params.id, req.user.id)
  } catch (err) {
    console.error('Failed to retry a video version:', err)
    res.status(500).json({ error: 'Failed to retry the version.' })
  }
})

router.post('/:id/versions/:version/export', async (req, res) => {
  const { error, value } = parseExportOptions(req.body)

  if (error) return res.status(400).json({ error })

  try {
    await queueExport(req, res, { options: value })
  } catch (err) {
    console.error('Failed to export a video version:', err)
    res.status(500).json({ error: 'Failed to export the MP4.' })
  }
})

router.post('/:id/versions/:version/export/cancel', async (req, res) => {
  try {
    const result = await cancelExport(versionTarget(req))

    if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: VERSION_NOT_FOUND_ERROR })
    if (result.status === VIDEO_RESULT_IDLE) return res.status(409).json({ error: EXPORT_IDLE_ERROR })

    cancelVideoVersion(result.versionId)
    await sendDetail(res, 200, req.params.id, req.user.id)
  } catch (err) {
    console.error('Failed to cancel a video export:', err)
    res.status(500).json({ error: 'Failed to cancel the export.' })
  }
})

router.get('/:id/versions/:version/preview', async (req, res) => {
  try {
    await sendPreview(req, res)
  } catch (err) {
    if (err instanceof VideoProjectError) return res.status(422).json({ error: err.message })

    console.error('Failed to build a video preview:', err)
    res.status(500).json({ error: 'Failed to load the preview.' })
  }
})

router.get('/:id/versions/:version/video', async (req, res) => {
  try {
    const media = await getVersionMedia({ ...versionTarget(req), kind: 'video' })
    if (!media) return res.status(404).json({ error: 'This version has no MP4.' })

    res.attachment(downloadName(media.title, req.params.version))
    sendMp4(req, res, media.data)
  } catch (err) {
    console.error('Failed to send a video file:', err)
    res.status(500).json({ error: 'Failed to download the video.' })
  }
})

router.get('/:id/versions/:version/subtitles', async (req, res) => {
  try {
    const owned = await getOwnedVersionVoiceover(versionTarget(req))

    if (!owned || !hasSubtitles(owned.voiceover)) return res.status(404).json({ error: NO_SUBTITLES_ERROR })

    res.attachment(downloadName(owned.title, req.params.version, SUBTITLES_EXTENSION))
    res.type(SUBTITLES_MIME_TYPE).send(buildSubtitles(owned.voiceover))
  } catch (err) {
    console.error('Failed to send the subtitles of a version:', err)
    res.status(500).json({ error: 'Failed to send the subtitles.' })
  }
})

router.get('/:id/versions/:version/thumbnail', async (req, res) => {
  try {
    const media = await getVersionMedia({ ...versionTarget(req), kind: 'thumbnail' })
    if (!media) return res.status(404).json({ error: 'This version has no thumbnail.' })

    res.type('image/jpeg').send(media.data)
  } catch (err) {
    console.error('Failed to send a video thumbnail:', err)
    res.status(500).json({ error: 'Failed to load the thumbnail.' })
  }
})

router.get('/:id/frames/:frameId', async (req, res) => {
  try {
    const image = await getFrameImage(req.params.id, req.user.id, Number(req.params.frameId))
    if (!image) return res.status(404).json({ error: 'Frame not found.' })

    res.type('image/png').send(image)
  } catch (err) {
    console.error('Failed to send a video frame:', err)
    res.status(500).json({ error: 'Failed to load the frames.' })
  }
})

router.post('/:id/versions/:version/share', async (req, res) => {
  const target = versionTarget(req)

  try {
    if (!(await getOwnedVersion(target))) return res.status(404).json({ error: VERSION_NOT_FOUND_ERROR })

    const shareId = await createOrRefreshVideoShare(target)

    if (!shareId) return await queueExport(req, res, { body: { url: null, exporting: true } })

    res.json({ url: `/api/share/videos/${shareId}` })
  } catch (err) {
    console.error('Failed to share a video:', err)
    res.status(500).json({ error: 'Failed to share the video.' })
  }
})

router.post('/:id/variants', async (req, res) => {
  const request = parseText(req.body?.request, 'request')
  if (request.error) return res.status(400).json({ error: request.error })

  try {
    const result = await createVariant(req.params.id, req.user.id, request.value)
    if (result.status === VIDEO_RESULT_NOT_FOUND) return res.status(404).json({ error: NOT_FOUND_ERROR })
    if (result.status === VIDEO_RESULT_CONFLICT) {
      return res.status(409).json({ error: 'The video has no version with a ready preview to start a variant from.' })
    }
    if (result.status === VIDEO_RESULT_INVALID) return res.status(409).json({ error: VARIANT_STAGE_ERROR })

    wakeVideoRunner()
    await sendDetail(res, 201, result.id, req.user.id)
  } catch (err) {
    console.error('Failed to create a video variant:', err)
    res.status(500).json({ error: 'Failed to create the variant.' })
  }
})

router.delete('/:id', async (req, res) => {
  const { id } = req.params

  try {
    const activeVersionIds = await listActiveVersionIds(id, req.user.id)
    if (!(await deleteVideo(id, req.user.id))) return res.status(404).json({ error: NOT_FOUND_ERROR })

    cancelStoryboardDraft(id)
    activeVersionIds.forEach(cancelVideoVersion)
    res.status(204).end()
  } catch (err) {
    console.error('Failed to delete a video:', err)
    res.status(500).json({ error: 'Failed to delete the video.' })
  }
})

export default router
