import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { videoFiles, videoFrames, videoMessages, videoVersions, videos, videoAssets } from './schema.js'
import {
  VIDEO_ACTIVE_STATUSES,
  VIDEO_KIND_COMPOSE,
  VIDEO_MAX_VERSION_INSTANTS,
  VIDEO_MESSAGE_MAX_LENGTH,
  VIDEO_PROJECT_FILE,
  VIDEO_PHASE_PREPARING,
  VIDEO_RESULT_CANCELLED,
  VIDEO_RESULT_CANCELLING,
  VIDEO_RESULT_CONFLICT,
  VIDEO_RESULT_IDLE,
  VIDEO_RESULT_INVALID,
  VIDEO_RESULT_NOT_FOUND,
  VIDEO_RESULT_OK,
  VIDEO_RESULT_PENDING,
  VIDEO_RESULT_TOO_LONG,
  VIDEO_RESULT_TOO_MANY_INSTANTS,
  VIDEO_ROLE_ASSISTANT,
  VIDEO_ROLE_USER,
  VIDEO_STAGE_PRODUCTION,
  VIDEO_STAGE_STORYBOARD,
  VIDEO_STATUS_CANCELLED,
  VIDEO_STATUS_FAILED,
  VIDEO_STATUS_QUEUED,
  VIDEO_STATUS_READY,
  VIDEO_STATUS_RUNNING,
} from '../constants.js'
import { withSceneIds } from '../video/scenes.js'

const RETRYABLE_STATUSES = [VIDEO_STATUS_FAILED, VIDEO_STATUS_CANCELLED]
const REQUEST_SEPARATOR = '\n\n'
const UNWRITTEN_REQUEST = 'Use the instants and files of this change, below.'
const CLEARED_PROGRESS = { phase: null, progress: null, step: null, etaSeconds: null }
const VIDEO_IN_PRODUCTION = sql`exists (select 1 from ${videos} where ${videos.id} = ${videoVersions.videoId} and ${videos.stage} = ${VIDEO_STAGE_PRODUCTION} for share)`

const versionColumns = {
  id: videoVersions.id,
  videoId: videoVersions.videoId,
  version: videoVersions.version,
  kind: videoVersions.kind,
  status: videoVersions.status,
  phase: videoVersions.phase,
  progress: videoVersions.progress,
  step: videoVersions.step,
  etaSeconds: videoVersions.etaSeconds,
  events: videoVersions.events,
  request: videoVersions.request,
  basedOn: videoVersions.basedOn,
  summary: videoVersions.summary,
  error: videoVersions.error,
  resume: videoVersions.resume,
  previewReady: videoVersions.previewReady,
  hasVideo: sql`${videoVersions.mp4} is not null`.mapWith(Boolean),
  hasThumbnail: sql`${videoVersions.thumbnail} is not null`.mapWith(Boolean),
  hasVoiceover: sql`${videoVersions.voiceover} is not null`.mapWith(Boolean),
  hasPlacedVoiceover: sql`${videoVersions.voiceover} @? '$[*].from'`.mapWith(Boolean),
  durationMs: videoVersions.durationMs,
  sizeBytes: videoVersions.sizeBytes,
  exportStatus: videoVersions.exportStatus,
  exportProgress: videoVersions.exportProgress,
  exportEtaSeconds: videoVersions.exportEtaSeconds,
  exportError: videoVersions.exportError,
  exportSubtitles: videoVersions.exportSubtitles,
  createdAt: videoVersions.createdAt,
  startedAt: videoVersions.startedAt,
  finishedAt: videoVersions.finishedAt,
}

const jobVideoColumns = {
  id: videos.id,
  userId: videos.userId,
  title: videos.title,
  brief: videos.brief,
  storyboard: videos.storyboard,
}

function ownedVideo(id, userId) {
  return and(eq(videos.id, id), eq(videos.userId, userId))
}

function ownedVideoIds(db, id, userId) {
  return db.select({ id: videos.id }).from(videos).where(ownedVideo(id, userId))
}

export function ownedVersion(db, { videoId, userId, version }) {
  return and(inArray(videoVersions.videoId, ownedVideoIds(db, videoId, userId)), eq(videoVersions.version, version))
}

function touchVideo(tx, videoId) {
  return tx.update(videos).set({ updatedAt: new Date() }).where(eq(videos.id, videoId))
}

function insertMessage(tx, message) {
  return tx.insert(videoMessages).values(message)
}

function lockVideo(tx, videoId, userId) {
  return tx
    .select({ id: videos.id, stage: videos.stage, pendingRequest: videos.pendingRequest })
    .from(videos)
    .where(ownedVideo(videoId, userId))
    .for('update')
    .limit(1)
}

function listVersionStates(tx, videoId) {
  return tx
    .select({
      id: videoVersions.id,
      version: videoVersions.version,
      status: videoVersions.status,
      previewReady: videoVersions.previewReady,
      basedOn: videoVersions.basedOn,
    })
    .from(videoVersions)
    .where(eq(videoVersions.videoId, videoId))
    .orderBy(desc(videoVersions.version))
}

function findCurrentPreview(versions) {
  const start = versions.findIndex(item => item.basedOn === null)
  const current = start === -1 ? versions : versions.slice(0, start + 1)

  return current.find(item => item.previewReady) ?? null
}

export async function startProduction(videoId, userId, check) {
  return getDb().transaction(async tx => {
    const [video] = await tx
      .select({
        id: videos.id,
        stage: videos.stage,
        brief: videos.brief,
        storyboard: videos.storyboard,
        storyboardBrief: videos.storyboardBrief,
        pendingRequest: videos.pendingRequest,
      })
      .from(videos)
      .where(ownedVideo(videoId, userId))
      .for('update')
      .limit(1)
    if (!video) return { status: VIDEO_RESULT_NOT_FOUND }
    if (video.stage !== VIDEO_STAGE_STORYBOARD || !video.storyboard) return { status: VIDEO_RESULT_CONFLICT }

    const error = await check({ ...video, storyboard: withSceneIds(video.storyboard) })
    if (error) return { status: VIDEO_RESULT_INVALID, error }

    const [latest] = await listVersionStates(tx, videoId)
    const version = (latest?.version ?? 0) + 1

    await tx
      .update(videos)
      .set({ stage: VIDEO_STAGE_PRODUCTION, pendingRequest: null, updatedAt: new Date() })
      .where(eq(videos.id, videoId))
    await tx.insert(videoVersions).values({
      videoId,
      version,
      kind: VIDEO_KIND_COMPOSE,
      status: VIDEO_STATUS_QUEUED,
      request: video.pendingRequest,
    })

    return { status: VIDEO_RESULT_OK }
  })
}

export async function createChangeRequest(videoId, userId, message) {
  return getDb().transaction(async tx => {
    const [video] = await lockVideo(tx, videoId, userId)
    if (!video) return { status: VIDEO_RESULT_NOT_FOUND }
    if (video.stage !== VIDEO_STAGE_PRODUCTION) return { status: VIDEO_RESULT_CONFLICT }

    const request = message.content || UNWRITTEN_REQUEST

    if (joinRequests(video.pendingRequest, request).length > VIDEO_MESSAGE_MAX_LENGTH) {
      return { status: VIDEO_RESULT_TOO_LONG }
    }

    const versions = await listVersionStates(tx, videoId)

    if (await overflowsInstants(tx, { videoId, version: nextVersionNumber(versions), message })) {
      return { status: VIDEO_RESULT_TOO_MANY_INSTANTS }
    }
    if (isComposing(versions[0])) return keepForNextVersion(tx, { video, latest: versions[0], request, message })

    const version = await queueNextVersion(tx, { video, versions, request })

    await insertMessage(tx, { videoId, role: VIDEO_ROLE_USER, ...message, version })
    await touchVideo(tx, videoId)

    return { status: VIDEO_RESULT_OK, version }
  })
}

function nextVersionNumber(versions) {
  return (versions[0]?.version ?? 0) + 1
}

async function overflowsInstants(tx, { videoId, version, message }) {
  const added = message.instants?.length ?? 0

  if (added === 0) return false

  const [row] = await tx
    .select({ total: sql`coalesce(sum(jsonb_array_length(${videoMessages.instants})), 0)`.mapWith(Number) })
    .from(videoMessages)
    .where(and(eq(videoMessages.videoId, videoId), eq(videoMessages.version, version)))

  return row.total + added > VIDEO_MAX_VERSION_INSTANTS
}

function isComposing(version) {
  return Boolean(version) && VIDEO_ACTIVE_STATUSES.includes(version.status)
}

function isKeptFilesRequest(pendingRequest, request) {
  return request === ATTACHMENTS_ONLY_REQUEST && Boolean(pendingRequest?.split(REQUEST_SEPARATOR).includes(request))
}

function joinRequests(pendingRequest, request) {
  if (isKeptFilesRequest(pendingRequest, request)) return pendingRequest

  return [pendingRequest, request].filter(Boolean).join(REQUEST_SEPARATOR)
}

async function keepForNextVersion(tx, { video, latest, request, message }) {
  await tx
    .update(videos)
    .set({ pendingRequest: joinRequests(video.pendingRequest, request) })
    .where(eq(videos.id, video.id))
  await insertMessage(tx, { videoId: video.id, role: VIDEO_ROLE_USER, ...message, version: latest.version + 1 })
  await touchVideo(tx, video.id)

  return { status: VIDEO_RESULT_PENDING }
}

async function queueNextVersion(tx, { video, versions, request = null }) {
  const version = nextVersionNumber(versions)
  const basedOn = findCurrentPreview(versions)?.version ?? null

  await tx.insert(videoVersions).values({
    videoId: video.id,
    version,
    kind: VIDEO_KIND_COMPOSE,
    status: VIDEO_STATUS_QUEUED,
    request: joinRequests(video.pendingRequest, request),
    basedOn,
  })
  if (video.pendingRequest) await tx.update(videos).set({ pendingRequest: null }).where(eq(videos.id, video.id))

  return version
}

async function startPendingRequest(tx, videoId) {
  const [video] = await tx
    .select({ id: videos.id, pendingRequest: videos.pendingRequest })
    .from(videos)
    .where(eq(videos.id, videoId))
    .for('update')

  if (!video?.pendingRequest) return

  const versions = await listVersionStates(tx, videoId)

  if (isComposing(versions[0])) return

  await queueNextVersion(tx, { video, versions })
}

async function copyFiles(tx, { fromVersionId, toVersionId }) {
  const rows = await tx
    .select({ path: videoFiles.path, content: videoFiles.content })
    .from(videoFiles)
    .where(eq(videoFiles.versionId, fromVersionId))
  if (rows.length === 0) return

  await tx.insert(videoFiles).values(rows.map(row => ({ ...row, versionId: toVersionId })))
}

async function copyAssets(tx, { fromVideoId, toVideoId }) {
  const rows = await tx
    .select({
      name: videoAssets.name,
      mimeType: videoAssets.mimeType,
      data: videoAssets.data,
      sha256: videoAssets.sha256,
      source: videoAssets.source,
    })
    .from(videoAssets)
    .where(eq(videoAssets.videoId, fromVideoId))
  if (rows.length === 0) return

  await tx.insert(videoAssets).values(rows.map(row => ({ ...row, videoId: toVideoId })))
}

function listVariantSources(tx, videoId) {
  return tx
    .select({
      id: videoVersions.id,
      previewReady: videoVersions.previewReady,
      basedOn: videoVersions.basedOn,
      readSources: videoVersions.readSources,
    })
    .from(videoVersions)
    .where(eq(videoVersions.videoId, videoId))
    .orderBy(desc(videoVersions.version))
}

export async function createVariant(sourceId, userId, request) {
  return getDb().transaction(async tx => {
    const [source] = await tx
      .select({ ...jobVideoColumns, stage: videos.stage })
      .from(videos)
      .where(ownedVideo(sourceId, userId))
      .limit(1)
    if (!source) return { status: VIDEO_RESULT_NOT_FOUND }
    if (source.stage !== VIDEO_STAGE_PRODUCTION) return { status: VIDEO_RESULT_INVALID }

    const preview = findCurrentPreview(await listVariantSources(tx, sourceId))
    if (!preview) return { status: VIDEO_RESULT_CONFLICT }

    const id = randomUUID()
    const { title, brief, storyboard } = source
    await tx
      .insert(videos)
      .values({ id, userId, title, brief, storyboard, stage: VIDEO_STAGE_PRODUCTION, parentVideoId: sourceId })
    await copyAssets(tx, { fromVideoId: sourceId, toVideoId: id })

    const [version] = await tx
      .insert(videoVersions)
      .values({
        videoId: id,
        version: 1,
        kind: VIDEO_KIND_COMPOSE,
        status: VIDEO_STATUS_QUEUED,
        request,
        readSources: preview.readSources,
      })
      .returning({ id: videoVersions.id })
    await copyFiles(tx, { fromVersionId: preview.id, toVersionId: version.id })
    await insertMessage(tx, { videoId: id, role: VIDEO_ROLE_USER, content: request, version: 1 })

    return { status: VIDEO_RESULT_OK, id }
  })
}

export async function materializeVersionFiles(job) {
  if (job.basedOn === null) return false

  return getDb().transaction(async tx => {
    const [{ total }] = await tx.select({ total: count() }).from(videoFiles).where(eq(videoFiles.versionId, job.id))
    if (total > 0) return false

    const [base] = await tx
      .select({ id: videoVersions.id, readSources: videoVersions.readSources })
      .from(videoVersions)
      .where(and(eq(videoVersions.videoId, job.videoId), eq(videoVersions.version, job.basedOn)))
      .limit(1)
    if (!base) return false

    await copyFiles(tx, { fromVersionId: base.id, toVersionId: job.id })
    await tx.update(videoVersions).set({ readSources: base.readSources }).where(eq(videoVersions.id, job.id))
    return true
  })
}

export async function saveVersionVoiceover(versionId, script) {
  await getDb().update(videoVersions).set({ voiceover: script }).where(eq(videoVersions.id, versionId))
}

export async function findVersionVoiceover(videoId, version) {
  const [row] = await getDb()
    .select({ voiceover: videoVersions.voiceover })
    .from(videoVersions)
    .where(and(eq(videoVersions.videoId, videoId), eq(videoVersions.version, version)))
    .limit(1)

  return row?.voiceover ?? null
}

export async function getOwnedVersionVoiceover({ videoId, userId, version }) {
  const [row] = await getDb()
    .select({ title: videos.title, voiceover: videoVersions.voiceover })
    .from(videoVersions)
    .innerJoin(videos, eq(videos.id, videoVersions.videoId))
    .where(and(ownedVideo(videoId, userId), eq(videoVersions.version, version), eq(videoVersions.previewReady, true)))
    .limit(1)

  return row ?? null
}

export async function getVersionVoiceover(versionId) {
  const [row] = await getDb()
    .select({ voiceover: videoVersions.voiceover })
    .from(videoVersions)
    .where(eq(videoVersions.id, versionId))
    .limit(1)

  return row?.voiceover ?? null
}

export async function listReadSources(versionId) {
  const [row] = await getDb()
    .select({ readSources: videoVersions.readSources })
    .from(videoVersions)
    .where(eq(videoVersions.id, versionId))
    .limit(1)

  return row?.readSources ?? []
}

export async function addReadSource(versionId, source) {
  await getDb()
    .update(videoVersions)
    .set({ readSources: sql`${videoVersions.readSources} || ${JSON.stringify([source])}::jsonb` })
    .where(eq(videoVersions.id, versionId))
}

export async function claimNextVersion() {
  return getDb().transaction(async tx => {
    const [next] = await tx
      .select({ id: videoVersions.id })
      .from(videoVersions)
      .where(eq(videoVersions.status, VIDEO_STATUS_QUEUED))
      .orderBy(asc(videoVersions.queuedAt), asc(videoVersions.id))
      .limit(1)
      .for('update', { skipLocked: true })
    if (!next) return null

    const [version] = await tx
      .update(videoVersions)
      .set({
        status: VIDEO_STATUS_RUNNING,
        ...CLEARED_PROGRESS,
        phase: VIDEO_PHASE_PREPARING,
        error: null,
        cancelRequested: false,
        attempts: sql`${videoVersions.attempts} + 1`,
        startedAt: new Date(),
        finishedAt: null,
      })
      .where(eq(videoVersions.id, next.id))
      .returning(versionColumns)
    const [video] = await tx.select(jobVideoColumns).from(videos).where(eq(videos.id, version.videoId)).limit(1)

    return { ...version, video }
  })
}

export async function saveVersionProgress(id, fields) {
  const [saved] = await getDb()
    .update(videoVersions)
    .set(fields)
    .where(and(eq(videoVersions.id, id), eq(videoVersions.status, VIDEO_STATUS_RUNNING)))
    .returning({ cancelRequested: videoVersions.cancelRequested })

  return saved ?? null
}

export async function markPreviewReady(job, { summary, durationMs, thumbnail, message }) {
  return getDb().transaction(async tx => {
    const [marked] = await tx
      .update(videoVersions)
      .set({
        status: VIDEO_STATUS_READY,
        ...CLEARED_PROGRESS,
        previewReady: true,
        summary,
        brief: job.video.brief,
        storyboard: job.video.storyboard,
        durationMs,
        thumbnail,
        finishedAt: new Date(),
      })
      .where(and(eq(videoVersions.id, job.id), eq(videoVersions.status, VIDEO_STATUS_RUNNING)))
      .returning({ id: videoVersions.id })

    if (!marked) return false

    for (const content of [summary, message]) {
      await insertMessage(tx, { videoId: job.videoId, role: VIDEO_ROLE_ASSISTANT, content, version: job.version })
    }

    await startPendingRequest(tx, job.videoId)
    await touchVideo(tx, job.videoId)

    return true
  })
}

export async function failVersion(job, { error, message }) {
  return getDb().transaction(async tx => {
    const [failed] = await tx
      .update(videoVersions)
      .set({ status: VIDEO_STATUS_FAILED, ...CLEARED_PROGRESS, error, finishedAt: new Date() })
      .where(and(eq(videoVersions.id, job.id), eq(videoVersions.status, VIDEO_STATUS_RUNNING)))
      .returning({ id: videoVersions.id })
    if (!failed) return false

    await insertMessage(tx, {
      videoId: job.videoId,
      role: VIDEO_ROLE_ASSISTANT,
      content: message,
      version: job.version,
    })
    await touchVideo(tx, job.videoId)

    return true
  })
}

export async function markVersionCancelled(id) {
  const [cancelled] = await getDb()
    .update(videoVersions)
    .set({ status: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS, finishedAt: new Date() })
    .where(and(eq(videoVersions.id, id), inArray(videoVersions.status, VIDEO_ACTIVE_STATUSES)))
    .returning({ id: videoVersions.id })

  return Boolean(cancelled)
}

export async function requeueInterruptedVersions() {
  return getDb().transaction(async tx => {
    await tx
      .update(videoVersions)
      .set({ status: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS, finishedAt: new Date() })
      .where(and(eq(videoVersions.status, VIDEO_STATUS_RUNNING), eq(videoVersions.cancelRequested, true)))
    const requeued = await tx
      .update(videoVersions)
      .set({ status: VIDEO_STATUS_QUEUED, ...CLEARED_PROGRESS, resume: true })
      .where(eq(videoVersions.status, VIDEO_STATUS_RUNNING))
      .returning({ id: videoVersions.id })

    return requeued.length
  })
}

async function cancelVersionRow(tx, latest) {
  if (latest.status === VIDEO_STATUS_QUEUED) {
    await tx
      .update(videoVersions)
      .set({ status: VIDEO_STATUS_CANCELLED, ...CLEARED_PROGRESS, finishedAt: new Date() })
      .where(eq(videoVersions.id, latest.id))
    return { status: VIDEO_RESULT_CANCELLED, versionId: latest.id }
  }

  await tx.update(videoVersions).set({ cancelRequested: true }).where(eq(videoVersions.id, latest.id))
  return { status: VIDEO_RESULT_CANCELLING, versionId: latest.id }
}

export async function cancelLatestVersion(videoId, userId) {
  return getDb().transaction(async tx => {
    const [video] = await lockVideo(tx, videoId, userId)
    if (!video) return { status: VIDEO_RESULT_NOT_FOUND }

    const [latest] = await listVersionStates(tx, videoId)

    if (!latest || !VIDEO_ACTIVE_STATUSES.includes(latest.status)) return { status: VIDEO_RESULT_IDLE }

    return cancelVersionRow(tx, latest)
  })
}

export async function listActiveVersionIds(videoId, userId) {
  const db = getDb()
  const rows = await db
    .select({ id: videoVersions.id })
    .from(videoVersions)
    .where(
      and(
        inArray(videoVersions.videoId, ownedVideoIds(db, videoId, userId)),
        or(
          inArray(videoVersions.status, VIDEO_ACTIVE_STATUSES),
          inArray(videoVersions.exportStatus, VIDEO_ACTIVE_STATUSES)
        )
      )
    )

  return rows.map(row => row.id)
}

export async function retryVersion({ videoId, userId, version }) {
  const db = getDb()
  const target = ownedVersion(db, { videoId, userId, version })

  const [requeued] = await db
    .update(videoVersions)
    .set({
      status: VIDEO_STATUS_QUEUED,
      ...CLEARED_PROGRESS,
      resume: true,
      error: null,
      cancelRequested: false,
      queuedAt: new Date(),
      finishedAt: null,
    })
    .where(and(target, inArray(videoVersions.status, RETRYABLE_STATUSES), VIDEO_IN_PRODUCTION))
    .returning({ id: videoVersions.id })

  if (requeued) return VIDEO_RESULT_OK

  const [existing] = await db.select({ id: videoVersions.id }).from(videoVersions).where(target).limit(1)

  return existing ? VIDEO_RESULT_CONFLICT : VIDEO_RESULT_NOT_FOUND
}

export async function listVersions(videoId) {
  return getDb()
    .select(versionColumns)
    .from(videoVersions)
    .where(eq(videoVersions.videoId, videoId))
    .orderBy(desc(videoVersions.version))
}

function projectNumber(key) {
  const pattern = String.raw`"${key}"\s*:\s*(\d+)`

  return sql`substring(${videoFiles.content} from ${pattern}::text)`.mapWith(Number)
}

export async function listVersionSummaries(videoIds) {
  if (videoIds.length === 0) return []

  return getDb()
    .select({
      videoId: videoVersions.videoId,
      version: videoVersions.version,
      status: videoVersions.status,
      phase: videoVersions.phase,
      progress: videoVersions.progress,
      etaSeconds: videoVersions.etaSeconds,
      previewReady: videoVersions.previewReady,
      hasThumbnail: versionColumns.hasThumbnail,
      durationMs: videoVersions.durationMs,
      queuedAt: videoVersions.queuedAt,
      startedAt: videoVersions.startedAt,
      width: projectNumber('width'),
      height: projectNumber('height'),
    })
    .from(videoVersions)
    .leftJoin(
      videoFiles,
      and(
        eq(videoFiles.versionId, videoVersions.id),
        eq(videoFiles.path, VIDEO_PROJECT_FILE),
        eq(videoVersions.previewReady, true)
      )
    )
    .where(inArray(videoVersions.videoId, videoIds))
    .orderBy(desc(videoVersions.version))
}

export async function listFrames(versionIds) {
  if (versionIds.length === 0) return []

  return getDb()
    .select({
      id: videoFrames.id,
      versionId: videoFrames.versionId,
      times: videoFrames.times,
      createdAt: videoFrames.createdAt,
    })
    .from(videoFrames)
    .where(inArray(videoFrames.versionId, versionIds))
    .orderBy(asc(videoFrames.id))
}

export async function getQueuePosition(versionId) {
  const [{ position }] = await getDb()
    .select({ position: count() })
    .from(videoVersions)
    .where(
      and(
        eq(videoVersions.status, VIDEO_STATUS_QUEUED),
        sql`(${videoVersions.queuedAt}, ${videoVersions.id}) <= (select queued_at, id from video_versions where id = ${versionId})`
      )
    )

  return Math.max(position, 1)
}

export async function listVideoRequests(videoId) {
  const { rows } = await getDb().execute(sql`
    with recursive lineage(id) as (
      select ${videoId}::uuid
      union
      select ${videos.parentVideoId} from ${videos}
      join lineage on ${videos.id} = lineage.id
      where ${videos.parentVideoId} is not null
    )
    select ${videoVersions.request} as "request"
    from ${videoVersions}
    where ${videoVersions.videoId} in (select id from lineage) and ${videoVersions.request} is not null
  `)

  return rows.map(row => row.request)
}

export async function listInstantVersions(videoId) {
  return getDb()
    .select({
      id: videoVersions.id,
      version: videoVersions.version,
      previewReady: videoVersions.previewReady,
      durationMs: videoVersions.durationMs,
      isStoryboardCurrent: sql`coalesce(${videoVersions.storyboard} = ${videos.storyboard}, false)`.mapWith(Boolean),
    })
    .from(videoVersions)
    .innerJoin(videos, eq(videos.id, videoVersions.videoId))
    .where(eq(videoVersions.videoId, videoId))
}

export async function getBaseVersion(videoId, version) {
  const [row] = await getDb()
    .select({ summary: videoVersions.summary, brief: videoVersions.brief })
    .from(videoVersions)
    .where(and(eq(videoVersions.videoId, videoId), eq(videoVersions.version, version)))
    .limit(1)

  return row ?? null
}

export async function getOwnedVersion({ videoId, userId, version }) {
  const db = getDb()
  const [row] = await db
    .select({ id: videoVersions.id, previewReady: videoVersions.previewReady })
    .from(videoVersions)
    .where(ownedVersion(db, { videoId, userId, version }))
    .limit(1)

  return row ?? null
}

const MEDIA_COLUMNS = { video: videoVersions.mp4, thumbnail: videoVersions.thumbnail }

export async function getVersionMedia({ videoId, userId, version, kind }) {
  const [row] = await getDb()
    .select({ title: videos.title, data: MEDIA_COLUMNS[kind] })
    .from(videoVersions)
    .innerJoin(videos, eq(videos.id, videoVersions.videoId))
    .where(and(ownedVideo(videoId, userId), eq(videoVersions.version, version)))
    .limit(1)

  return row?.data ? row : null
}
