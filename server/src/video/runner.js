import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  claimNextVersion,
  failVersion,
  getVersionVoiceover,
  markPreviewReady,
  markVersionCancelled,
  materializeVersionFiles,
  requeueInterruptedVersions,
  saveVersionProgress,
} from '../db/video-versions.js'
import {
  claimNextExport,
  completeExport,
  failExport,
  markExportCancelled,
  requeueInterruptedExports,
  saveExportProgress,
} from '../db/video-exports.js'
import { loadVideoAssets, readProjectFiles } from '../db/video-files.js'
import { bundleProject } from './bundle.js'
import { loadKit } from './kit.js'
import { renderVideo } from './render.js'
import { captureFrame } from './contact-sheet.js'
import { encodeThumbnail } from './thumbnail.js'
import { composeVideo } from './agent.js'
import { keepUiPieces } from './keep-ui-pieces.js'
import { notifyExportOutcome, notifyVersionOutcome } from './notify.js'
import { createProgressReporter, formatClock } from './progress.js'
import { VideoProjectError } from './project-error.js'
import { subtitleCues } from './subtitles.js'
import { loadVersionVoiceover, prepareVersionVoiceover, saveVoicePlacements } from './version-voiceover.js'
import { isNarrated } from './narration.js'
import config from '../config.js'
import {
  MS_PER_SECOND,
  VIDEO_PHASE_COMPOSING,
  VIDEO_PHASE_FINALIZING,
  VIDEO_PHASE_MUSIC,
  VIDEO_PHASE_PREPARING,
  VIDEO_PHASE_RENDERING,
  VIDEO_PHASE_VOICE,
  VIDEO_STATUS_FAILED,
  VIDEO_STATUS_READY,
} from '../constants.js'

const SLOTS_PER_TYPE = 1
const POLL_INTERVAL_MS = 15_000
const THUMBNAIL_POSITION = 0.35
const WORK_ROOT = join(tmpdir(), 'soporti-videos')
const GENERIC_FAILURE = 'Something went wrong while making this version. Try again.'
const GENERIC_EXPORT_FAILURE = 'Something went wrong while exporting the MP4. Try again.'

const EXPORT_PROGRESS_SPANS = {
  [VIDEO_PHASE_MUSIC]: [0, 5],
  [VIDEO_PHASE_RENDERING]: [5, 95],
  [VIDEO_PHASE_FINALIZING]: [95, 100],
}

const loop = { timer: null, draining: false, again: false, stopped: true }

const JOB_TYPES = [
  {
    claim: claimNextVersion,
    save: saveVersionProgress,
    run: composePhases,
    succeed: recordSuccess,
    fail: recordFailure,
    cancel: job => markVersionCancelled(job.id),
    running: new Map(),
  },
  {
    claim: claimNextExport,
    save: saveExportProgress,
    run: exportPhases,
    succeed: recordExportSuccess,
    fail: recordExportFailure,
    cancel: job => markExportCancelled(job.id),
    running: new Map(),
  },
]

function toExportProgress({ phase, done, total, etaSeconds }) {
  const [from, to] = EXPORT_PROGRESS_SPANS[phase]
  const fraction = total > 0 ? done / total : 0

  return { progress: Math.round(from + (to - from) * fraction), etaSeconds: etaSeconds ?? null }
}

async function loadSubtitles(job) {
  if (!job.subtitles) return []

  return subtitleCues((await getVersionVoiceover(job.id)) ?? [])
}

async function bundleForRender(job) {
  const [files, assets, voiceover, subtitles] = await Promise.all([
    readProjectFiles(job.id),
    loadVideoAssets(job.videoId),
    loadVersionVoiceover(job.id, job.videoId),
    loadSubtitles(job),
  ])

  return bundleProject({ files, assets, kit: loadKit(), mode: 'render', voiceover, subtitles }).html
}

async function drawThumbnail(job, { durationMs, signal }) {
  try {
    const html = await bundleForRender(job)
    const png = await captureFrame({ html, t: (durationMs / MS_PER_SECOND) * THUMBNAIL_POSITION, signal })

    return await encodeThumbnail(png)
  } catch (error) {
    if (signal.aborted) throw error

    console.error('[videos] Failed to draw the thumbnail of a video version:', job.id, error)

    return null
  }
}

async function recordVoiceover(job, { signal, reporter }) {
  if (!isNarrated(job.video.brief)) return { script: null, storyboard: job.video.storyboard, notes: [] }

  reporter.update({ phase: VIDEO_PHASE_VOICE, progress: null, step: 'Reading the script aloud' })

  const voiceover = await prepareVersionVoiceover(job, { signal })

  signal.throwIfAborted()

  return voiceover
}

async function composePhases(job, { signal, reporter }) {
  const { script, storyboard, notes } = await recordVoiceover(job, { signal, reporter })

  reporter.update({ phase: VIDEO_PHASE_PREPARING, progress: null, step: 'Preparing the project files' })
  await materializeVersionFiles(job)
  signal.throwIfAborted()

  reporter.update({ phase: VIDEO_PHASE_COMPOSING, step: 'Reading the brief and the storyboard' })

  const voiced = { ...job, video: { ...job.video, storyboard }, voiceover: script }
  const { summary, durationMs, voices } = await composeVideo(voiced, { signal, reporter })

  signal.throwIfAborted()

  await saveVoicePlacements(job.id, { voices })

  reporter.step('Drawing the thumbnail')

  const thumbnail = await drawThumbnail(job, { durationMs, signal })

  return { summary, durationMs, thumbnail, notes }
}

async function exportPhases(job, { signal, reporter }) {
  const html = await bundleForRender(job)
  const workDir = join(WORK_ROOT, `${job.id}-${Date.now()}`)

  try {
    const video = await renderVideo({
      html,
      workDir,
      signal,
      onProgress: event => reporter.update(toExportProgress(event)),
    })
    const mp4 = await readFile(video.mp4Path)

    return { mp4, durationMs: video.durationMs, sizeBytes: video.sizeBytes }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

async function recordSuccess(job, { notes, ...preview }) {
  const ready = `Version ${job.version} is ready (${formatClock(preview.durationMs / MS_PER_SECOND)}).`
  const message = [ready, ...notes].join(' ')

  if (!(await markPreviewReady(job, { ...preview, message }))) return

  await keepUiPiecesQuietly(job)
  await notifyVersionOutcome({ job, status: VIDEO_STATUS_READY, durationMs: preview.durationMs })
}

async function keepUiPiecesQuietly(job) {
  try {
    await keepUiPieces(job)
  } catch (err) {
    console.error('[videos] Failed to keep the UI pieces of a video version:', job.id, err)
  }
}

async function recordExportSuccess(job, media) {
  if (!(await completeExport(job, media))) return

  await notifyExportOutcome({ job, status: VIDEO_STATUS_READY })
}

function describeFailure(job, error, fallback) {
  if (error instanceof VideoProjectError) return error.message

  console.error('[videos] Failed to process a video version:', job.id, error)

  return fallback
}

async function recordFailure(job, error) {
  const reason = describeFailure(job, error, GENERIC_FAILURE)

  if (!(await failVersion(job, { error: reason, message: `Version ${job.version} failed: ${reason}` }))) return

  await notifyVersionOutcome({ job, status: VIDEO_STATUS_FAILED, error: reason })
}

async function recordExportFailure(job, error) {
  const reason = describeFailure(job, error, GENERIC_EXPORT_FAILURE)

  if (!(await failExport(job, { error: reason }))) return

  await notifyExportOutcome({ job, status: VIDEO_STATUS_FAILED, error: reason })
}

async function processJob(type, job, controller) {
  const { signal } = controller
  const reporter = createProgressReporter(job, { save: type.save, onCancelRequested: () => controller.abort() })

  try {
    const outcome = await type.run(job, { signal, reporter })

    await reporter.close()
    signal.throwIfAborted()
    await type.succeed(job, outcome)
  } catch (error) {
    await reporter.close()
    await (signal.aborted ? type.cancel(job) : type.fail(job, error))
  }
}

function launch(type, job) {
  const controller = new AbortController()

  type.running.set(job.id, controller)

  processJob(type, job, controller)
    .catch(err => console.error('[videos] Failed to record the outcome of a video job:', job.id, err))
    .finally(() => {
      type.running.delete(job.id)
      wakeVideoRunner()
    })
}

function countRunningJobs() {
  return JOB_TYPES.reduce((total, type) => total + type.running.size, 0)
}

function hasFreeSlot(type) {
  const running = config.video.sharedSlot ? countRunningJobs() : type.running.size

  return running < SLOTS_PER_TYPE
}

async function claimNextJob() {
  for (const type of JOB_TYPES) {
    if (!hasFreeSlot(type)) continue

    const job = await type.claim()

    if (job) return { type, job }
  }

  return null
}

async function claimWhileFree() {
  while (!loop.stopped) {
    const next = await claimNextJob()

    if (!next) return

    launch(next.type, next.job)
  }
}

async function drain() {
  if (loop.draining) {
    loop.again = true
    return
  }

  loop.draining = true
  try {
    do {
      loop.again = false
      await claimWhileFree()
    } while (loop.again)
  } finally {
    loop.draining = false
  }
}

export function wakeVideoRunner() {
  if (loop.stopped) return

  drain().catch(err => console.error('[videos] Failed to claim a queued video job:', err))
}

export async function startVideoRunner() {
  await rm(WORK_ROOT, { recursive: true, force: true })
  const requeued = await requeueInterruptedVersions()
  if (requeued > 0) console.log(`[videos] Re-queued ${requeued} video version(s) interrupted by the restart.`)

  const requeuedExports = await requeueInterruptedExports()

  if (requeuedExports > 0)
    console.log(`[videos] Re-queued ${requeuedExports} MP4 export(s) interrupted by the restart.`)

  loop.stopped = false
  loop.timer = setInterval(wakeVideoRunner, POLL_INTERVAL_MS)
  loop.timer.unref()
  wakeVideoRunner()
}

export function stopVideoRunner() {
  loop.stopped = true
  clearInterval(loop.timer)
  loop.timer = null
}

export function cancelVideoVersion(versionId) {
  for (const type of JOB_TYPES) type.running.get(versionId)?.abort()
}
