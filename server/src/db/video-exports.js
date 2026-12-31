import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { videoVersions, videos } from './schema.js'
import { ownedVersion } from './video-versions.js'
import {
  VIDEO_ACTIVE_STATUSES,
  VIDEO_RESULT_CANCELLED,
  VIDEO_RESULT_CANCELLING,
  VIDEO_RESULT_CONFLICT,
  VIDEO_RESULT_IDLE,
  VIDEO_RESULT_INVALID,
  VIDEO_RESULT_NOT_FOUND,
  VIDEO_RESULT_OK,
  VIDEO_STATUS_CANCELLED,
  VIDEO_STATUS_FAILED,
  VIDEO_STATUS_QUEUED,
  VIDEO_STATUS_READY,
  VIDEO_STATUS_RUNNING,
} from '../constants.js'

const KEPT_VIDEOS_PER_VIDEO = 2
const RESTARTABLE_STATUSES = [VIDEO_STATUS_FAILED, VIDEO_STATUS_CANCELLED]
const CLEARED_PROGRESS = { exportProgress: null, exportEtaSeconds: null }
const CLEARED_VIDEO = { mp4: null, sizeBytes: null, exportedAt: null }

const jobColumns = {
  id: videoVersions.id,
  videoId: videoVersions.videoId,
  version: videoVersions.version,
  subtitles: videoVersions.exportSubtitles,
}
const jobVideoColumns = { id: videos.id, userId: videos.userId, title: videos.title }
const exportStateColumns = {
  id: videoVersions.id,
  status: videoVersions.status,
  hasVideo: sql`${videoVersions.mp4} is not null`.mapWith(Boolean),
  hasPlacedVoiceover: sql`${videoVersions.voiceover} @? '$[*].from'`.mapWith(Boolean),
  exportStatus: videoVersions.exportStatus,
  exportSubtitles: videoVersions.exportSubtitles,
}

function changesSubtitles(version, subtitles) {
  return subtitles !== undefined && subtitles !== version.exportSubtitles
}

function canStartExport(version, subtitles) {
  if (version.hasVideo) return changesSubtitles(version, subtitles)

  return version.exportStatus === null || RESTARTABLE_STATUSES.includes(version.exportStatus)
}

function runningExport(id) {
  return and(eq(videoVersions.id, id), eq(videoVersions.exportStatus, VIDEO_STATUS_RUNNING))
}

async function findOwnedVersion(db, owned) {
  const [row] = await db
    .select({ id: videoVersions.id, status: videoVersions.status })
    .from(videoVersions)
    .where(owned)
    .limit(1)

  return row ?? null
}

export async function requestExport(target, { subtitles } = {}) {
  return getDb().transaction(async tx => {
    const [version] = await tx
      .select(exportStateColumns)
      .from(videoVersions)
      .where(ownedVersion(tx, target))
      .for('update')

    if (!version) return VIDEO_RESULT_NOT_FOUND
    if (version.status !== VIDEO_STATUS_READY) return VIDEO_RESULT_CONFLICT
    if (subtitles && !version.hasPlacedVoiceover) return VIDEO_RESULT_INVALID
    if (!canStartExport(version, subtitles)) return VIDEO_RESULT_OK

    await tx
      .update(videoVersions)
      .set({
        ...CLEARED_VIDEO,
        exportStatus: VIDEO_STATUS_QUEUED,
        exportSubtitles: subtitles ?? version.exportSubtitles,
        ...CLEARED_PROGRESS,
        exportError: null,
        exportCancelRequested: false,
        exportQueuedAt: new Date(),
      })
      .where(eq(videoVersions.id, version.id))

    return VIDEO_RESULT_OK
  })
}

export async function cancelExport(target) {
  const db = getDb()
  const owned = ownedVersion(db, target)

  const [cancelled] = await db
    .update(videoVersions)
    .set({ exportStatus: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS })
    .where(and(owned, eq(videoVersions.exportStatus, VIDEO_STATUS_QUEUED)))
    .returning({ id: videoVersions.id })

  if (cancelled) return { status: VIDEO_RESULT_CANCELLED, versionId: cancelled.id }

  const [cancelling] = await db
    .update(videoVersions)
    .set({ exportCancelRequested: true })
    .where(and(owned, eq(videoVersions.exportStatus, VIDEO_STATUS_RUNNING)))
    .returning({ id: videoVersions.id })

  if (cancelling) return { status: VIDEO_RESULT_CANCELLING, versionId: cancelling.id }

  const existing = await findOwnedVersion(db, owned)

  return { status: existing ? VIDEO_RESULT_IDLE : VIDEO_RESULT_NOT_FOUND }
}

export async function claimNextExport() {
  return getDb().transaction(async tx => {
    const [next] = await tx
      .select({ id: videoVersions.id })
      .from(videoVersions)
      .where(eq(videoVersions.exportStatus, VIDEO_STATUS_QUEUED))
      .orderBy(asc(videoVersions.exportQueuedAt), asc(videoVersions.id))
      .limit(1)
      .for('update', { skipLocked: true })

    if (!next) return null

    const [job] = await tx
      .update(videoVersions)
      .set({
        exportStatus: VIDEO_STATUS_RUNNING,
        ...CLEARED_PROGRESS,
        exportProgress: 0,
        exportError: null,
        exportCancelRequested: false,
      })
      .where(eq(videoVersions.id, next.id))
      .returning(jobColumns)
    const [video] = await tx.select(jobVideoColumns).from(videos).where(eq(videos.id, job.videoId)).limit(1)

    return { ...job, video }
  })
}

export async function saveExportProgress(id, { progress, etaSeconds }) {
  const [saved] = await getDb()
    .update(videoVersions)
    .set({ exportProgress: progress, exportEtaSeconds: etaSeconds })
    .where(runningExport(id))
    .returning({ cancelRequested: videoVersions.exportCancelRequested })

  return saved ?? null
}

async function dropOlderVideos(tx, videoId) {
  const exported = await tx
    .select({ id: videoVersions.id })
    .from(videoVersions)
    .where(and(eq(videoVersions.videoId, videoId), isNotNull(videoVersions.mp4)))
    .orderBy(sql`${videoVersions.exportedAt} desc nulls last`, sql`${videoVersions.id} desc`)
  const dropped = exported.slice(KEPT_VIDEOS_PER_VIDEO).map(row => row.id)

  if (dropped.length === 0) return

  await tx.update(videoVersions).set({ mp4: null }).where(inArray(videoVersions.id, dropped))
}

export async function completeExport(job, { mp4, sizeBytes, durationMs }) {
  return getDb().transaction(async tx => {
    const [completed] = await tx
      .update(videoVersions)
      .set({
        exportStatus: null,
        ...CLEARED_PROGRESS,
        mp4,
        sizeBytes,
        durationMs: sql`coalesce(${videoVersions.durationMs}, ${durationMs})`,
        exportedAt: new Date(),
      })
      .where(runningExport(job.id))
      .returning({ id: videoVersions.id })

    if (!completed) return false

    await dropOlderVideos(tx, job.videoId)

    return true
  })
}

export async function failExport(job, { error }) {
  const [failed] = await getDb()
    .update(videoVersions)
    .set({ exportStatus: VIDEO_STATUS_FAILED, ...CLEARED_PROGRESS, exportError: error })
    .where(runningExport(job.id))
    .returning({ id: videoVersions.id })

  return Boolean(failed)
}

export async function markExportCancelled(id) {
  const [cancelled] = await getDb()
    .update(videoVersions)
    .set({ exportStatus: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS })
    .where(and(eq(videoVersions.id, id), inArray(videoVersions.exportStatus, VIDEO_ACTIVE_STATUSES)))
    .returning({ id: videoVersions.id })

  return Boolean(cancelled)
}

export async function requeueInterruptedExports() {
  return getDb().transaction(async tx => {
    await tx
      .update(videoVersions)
      .set({ exportStatus: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS })
      .where(and(eq(videoVersions.exportStatus, VIDEO_STATUS_RUNNING), eq(videoVersions.exportCancelRequested, true)))

    const requeued = await tx
      .update(videoVersions)
      .set({ exportStatus: VIDEO_STATUS_QUEUED, ...CLEARED_PROGRESS })
      .where(eq(videoVersions.exportStatus, VIDEO_STATUS_RUNNING))
      .returning({ id: videoVersions.id })

    return requeued.length
  })
}
