import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { getDb } from './index.js'
import { videoMessages, videoVersions, videos } from './schema.js'
import { withSceneIds } from '../video/scenes.js'
import {
  VIDEO_ACTIVE_STATUSES,
  VIDEO_RESULT_COMPOSING,
  VIDEO_RESULT_CONFLICT,
  VIDEO_RESULT_IDLE,
  VIDEO_RESULT_INVALID,
  VIDEO_RESULT_NOT_FOUND,
  VIDEO_RESULT_OK,
  VIDEO_ROLE_ASSISTANT,
  VIDEO_ROLE_USER,
  VIDEO_STAGE_DRAFTING,
  VIDEO_STAGE_STORYBOARD,
} from '../constants.js'

const summaryColumns = {
  id: videos.id,
  title: videos.title,
  stage: videos.stage,
  brief: videos.brief,
  updatedAt: videos.updatedAt,
}

const parentVideos = alias(videos, 'parent_videos')

const detailColumns = {
  ...summaryColumns,
  storyboard: videos.storyboard,
  storyboardNotices: videos.storyboardNotices,
  storyboardBrief: videos.storyboardBrief,
  storyboardError: videos.storyboardError,
  pendingRequest: videos.pendingRequest,
  parentVideoId: videos.parentVideoId,
  createdAt: videos.createdAt,
}

function attachmentsWithoutText() {
  const files = sql`jsonb_array_elements(${videoMessages.attachments}) with ordinality as file(item, position)`

  return sql`(select coalesce(jsonb_agg(file.item - 'text' order by file.position), '[]'::jsonb) from ${files})`
}

function messageColumns({ withDocumentText }) {
  return {
    id: videoMessages.id,
    role: videoMessages.role,
    content: videoMessages.content,
    attachments: withDocumentText ? videoMessages.attachments : attachmentsWithoutText(),
    instants: videoMessages.instants,
    version: videoMessages.version,
    createdAt: videoMessages.createdAt,
  }
}

function storyboardSeconds() {
  return sql`(${videos.storyboard} ->> 'durationSeconds')::double precision`.mapWith(Number)
}

function ownedVideo(id, userId) {
  return and(eq(videos.id, id), eq(videos.userId, userId))
}

function ownedVideoInStage(id, userId, stage) {
  return and(ownedVideo(id, userId), eq(videos.stage, stage))
}

export async function createVideo(userId, { title, brief, parentVideoId = null }) {
  const [row] = await getDb()
    .insert(videos)
    .values({ id: randomUUID(), userId, title, brief, stage: VIDEO_STAGE_DRAFTING, parentVideoId })
    .returning({ id: videos.id })

  return row.id
}

export async function listVideoSummaries(userId) {
  return getDb()
    .select({ ...summaryColumns, storyboardSeconds: storyboardSeconds(), parentVideoId: parentVideos.id })
    .from(videos)
    .leftJoin(parentVideos, and(eq(parentVideos.id, videos.parentVideoId), eq(parentVideos.userId, userId)))
    .where(eq(videos.userId, userId))
    .orderBy(desc(videos.createdAt))
}

export async function getVideo(id, userId, { withDocumentText = false } = {}) {
  const [video] = await getDb().select(detailColumns).from(videos).where(ownedVideo(id, userId)).limit(1)
  if (!video) return null

  const messages = await getDb()
    .select(messageColumns({ withDocumentText }))
    .from(videoMessages)
    .where(eq(videoMessages.videoId, id))
    .orderBy(asc(videoMessages.id))

  return { ...video, storyboard: withSceneIds(video.storyboard), messages }
}

export async function claimStoryboardDraft(id, userId, { message = null } = {}) {
  return getDb().transaction(async tx => {
    const [claimed] = await tx
      .update(videos)
      .set({ stage: VIDEO_STAGE_DRAFTING, storyboardError: null, updatedAt: new Date() })
      .where(ownedVideoInStage(id, userId, VIDEO_STAGE_STORYBOARD))
      .returning({ id: videos.id })
    if (!claimed) return false

    if (message) await tx.insert(videoMessages).values({ videoId: id, role: VIDEO_ROLE_USER, ...message })

    return true
  })
}

export async function listMessageAttachments(videoId) {
  return getDb()
    .select({ version: videoMessages.version, attachments: videoMessages.attachments })
    .from(videoMessages)
    .where(and(eq(videoMessages.videoId, videoId), sql`jsonb_array_length(${videoMessages.attachments}) > 0`))
    .orderBy(asc(videoMessages.id))
}

export async function listMessageInstants(videoId, version) {
  const rows = await getDb()
    .select({ instants: videoMessages.instants })
    .from(videoMessages)
    .where(
      and(
        eq(videoMessages.videoId, videoId),
        eq(videoMessages.version, version),
        sql`jsonb_array_length(${videoMessages.instants}) > 0`
      )
    )
    .orderBy(asc(videoMessages.id))

  return rows.flatMap(row => row.instants)
}

export async function saveStoryboard(id, userId, { title, storyboard, notices, reply, brief }) {
  return getDb().transaction(async tx => {
    const [saved] = await tx
      .update(videos)
      .set({
        title,
        storyboard,
        storyboardNotices: notices,
        storyboardBrief: brief,
        stage: VIDEO_STAGE_STORYBOARD,
        storyboardError: null,
        updatedAt: new Date(),
      })
      .where(ownedVideoInStage(id, userId, VIDEO_STAGE_DRAFTING))
      .returning({ id: videos.id })
    if (!saved) return false

    await tx.insert(videoMessages).values({ videoId: id, role: VIDEO_ROLE_ASSISTANT, content: reply })

    return true
  })
}

export async function editStoryboard(id, userId, applyEdit) {
  return getDb().transaction(async tx => {
    const [video] = await tx
      .select({ stage: videos.stage, storyboard: videos.storyboard })
      .from(videos)
      .where(ownedVideo(id, userId))
      .for('update')
      .limit(1)

    if (!video) return { status: VIDEO_RESULT_NOT_FOUND }
    if (video.stage !== VIDEO_STAGE_STORYBOARD || !video.storyboard) {
      return { status: VIDEO_RESULT_CONFLICT, stage: video.stage }
    }

    const edited = applyEdit(withSceneIds(video.storyboard))

    if (edited.error) return { status: VIDEO_RESULT_INVALID, error: edited.error }

    await tx.update(videos).set({ storyboard: edited.value, updatedAt: new Date() }).where(ownedVideo(id, userId))

    return { status: VIDEO_RESULT_OK }
  })
}

async function hasActiveVersion(tx, videoId) {
  const [active] = await tx
    .select({ id: videoVersions.id })
    .from(videoVersions)
    .where(and(eq(videoVersions.videoId, videoId), inArray(videoVersions.status, VIDEO_ACTIVE_STATUSES)))
    .limit(1)

  return Boolean(active)
}

function briefFields(video, { brief, title }) {
  const fields = { brief, storyboardBrief: video.storyboardBrief ?? video.brief, updatedAt: new Date() }

  return title ? { ...fields, title } : fields
}

function editedBriefFields(video, plan) {
  const fields = briefFields(video, plan)

  if (!plan.redraft) return fields

  return { ...fields, stage: VIDEO_STAGE_DRAFTING, storyboardError: null }
}

export async function editBrief(id, userId, planEdit) {
  return getDb().transaction(async tx => {
    const [video] = await tx
      .select({
        stage: videos.stage,
        brief: videos.brief,
        storyboard: videos.storyboard,
        storyboardBrief: videos.storyboardBrief,
      })
      .from(videos)
      .where(ownedVideo(id, userId))
      .for('update')
      .limit(1)

    if (!video) return { status: VIDEO_RESULT_NOT_FOUND }
    if (video.stage === VIDEO_STAGE_DRAFTING) return { status: VIDEO_RESULT_CONFLICT }

    const plan = planEdit({ ...video, storyboard: withSceneIds(video.storyboard) })

    if (!plan) return { status: VIDEO_RESULT_IDLE }
    if (await hasActiveVersion(tx, id)) return { status: VIDEO_RESULT_COMPOSING }

    await tx.update(videos).set(editedBriefFields(video, plan)).where(ownedVideo(id, userId))

    return { status: VIDEO_RESULT_OK, redraft: plan.redraft }
  })
}

export async function failStoryboard(id, userId, error) {
  const [failed] = await getDb()
    .update(videos)
    .set({ stage: VIDEO_STAGE_STORYBOARD, storyboardError: error, updatedAt: new Date() })
    .where(ownedVideoInStage(id, userId, VIDEO_STAGE_DRAFTING))
    .returning({ id: videos.id })

  return Boolean(failed)
}

export async function failInterruptedStoryboards(error, activeIds) {
  const failed = await getDb()
    .update(videos)
    .set({ stage: VIDEO_STAGE_STORYBOARD, storyboardError: error, updatedAt: new Date() })
    .where(and(eq(videos.stage, VIDEO_STAGE_DRAFTING), notInArray(videos.id, activeIds)))
    .returning({ id: videos.id })

  return failed.length
}

export async function deleteVideo(id, userId) {
  const [deleted] = await getDb().delete(videos).where(ownedVideo(id, userId)).returning({ id: videos.id })

  return Boolean(deleted)
}
