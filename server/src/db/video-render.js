import { FORMATS } from '../video/bundle.js'
import { findLongNarrations, isNarrated, withNarrationSeconds } from '../video/narration.js'
import { withSceneIds } from '../video/scenes.js'
import { VIDEO_STAGE_PRODUCTION, VIDEO_STATUS_QUEUED, VIDEO_STATUS_RUNNING } from '../constants.js'

const MS_PER_SECOND = 1000
const START_FIELDS = { [VIDEO_STATUS_QUEUED]: 'queuedAt', [VIDEO_STATUS_RUNNING]: 'startedAt' }

function deriveStatus(stage, latest) {
  if (stage !== VIDEO_STAGE_PRODUCTION || !latest) return stage

  return latest.status
}

function toFrameView(frame) {
  return { id: frame.id, times: frame.times, createdAt: frame.createdAt }
}

function toSceneTime(scene) {
  return { id: scene.id, title: scene.title, start: scene.start, end: scene.end }
}

function toVersionView(version, frames) {
  return {
    version: version.version,
    kind: version.kind,
    status: version.status,
    phase: version.phase,
    progress: version.progress,
    step: version.step,
    etaSeconds: version.etaSeconds,
    events: version.events,
    frames: frames.map(toFrameView),
    request: version.request,
    basedOn: version.basedOn,
    error: version.error,
    previewReady: version.previewReady,
    hasVideo: version.hasVideo,
    hasThumbnail: version.hasThumbnail,
    hasVoiceover: version.hasVoiceover,
    hasSubtitles: version.previewReady && version.hasPlacedVoiceover,
    durationMs: version.durationMs,
    sizeBytes: version.sizeBytes,
    scenes: (withSceneIds(version.storyboard)?.scenes ?? []).map(toSceneTime),
    export: {
      status: version.exportStatus,
      progress: version.exportProgress,
      etaSeconds: version.exportEtaSeconds,
      error: version.exportError,
      subtitles: version.exportSubtitles,
    },
    createdAt: version.createdAt,
    startedAt: version.startedAt,
    finishedAt: version.finishedAt,
  }
}

function groupFrames(frames) {
  const byVersion = new Map()
  for (const frame of frames) {
    byVersion.set(frame.versionId, [...(byVersion.get(frame.versionId) ?? []), frame])
  }

  return byVersion
}

function projectFormat(version) {
  return FORMATS.find(format => format.width === version?.width && format.height === version?.height)?.label
}

function durationSeconds(preview, video) {
  if (preview?.durationMs == null) return video.storyboardSeconds ?? video.brief.durationSeconds

  return Math.round(preview.durationMs / MS_PER_SECOND)
}

function versionStartedAt(latest) {
  const field = START_FIELDS[latest?.status]

  return field ? latest[field] : null
}

export function toVideoSummary(video, versions = []) {
  const [latest] = versions
  const preview = versions.find(version => version.previewReady)

  return {
    id: video.id,
    title: video.title,
    status: deriveStatus(video.stage, latest),
    phase: latest?.phase ?? null,
    progress: latest?.progress ?? null,
    etaSeconds: latest?.etaSeconds ?? null,
    format: projectFormat(preview) ?? video.brief.format,
    durationSeconds: durationSeconds(preview, video),
    repos: video.brief.repos,
    parentVideoId: video.parentVideoId,
    latestVersion: latest?.version ?? null,
    previewVersion: preview?.version ?? null,
    thumbnailVersion: versions.find(version => version.hasThumbnail)?.version ?? null,
    startedAt: versionStartedAt(latest),
    updatedAt: video.updatedAt,
  }
}

function toStoryboardView(video, narrationDurations) {
  if (!video.storyboard || !isNarrated(video.brief)) {
    return { storyboard: video.storyboard, storyboardNotices: video.storyboardNotices }
  }

  return {
    storyboard: withNarrationSeconds(video.storyboard, narrationDurations),
    storyboardNotices: {
      ...video.storyboardNotices,
      longNarrations: findLongNarrations(video.storyboard.scenes, narrationDurations),
    },
  }
}

export function toVideoDetail(
  video,
  { versions = [], frames = [], queuePosition = null, narrationDurations = new Map() } = {}
) {
  const framesByVersion = groupFrames(frames)

  return {
    id: video.id,
    title: video.title,
    status: deriveStatus(video.stage, versions[0]),
    stage: video.stage,
    brief: video.brief,
    ...toStoryboardView(video, narrationDurations),
    storyboardError: video.storyboardError,
    pendingRequest: video.pendingRequest,
    parentVideoId: video.parentVideoId,
    messages: video.messages,
    versions: versions.map(version => toVersionView(version, framesByVersion.get(version.id) ?? [])),
    queuePosition,
    createdAt: video.createdAt,
    updatedAt: video.updatedAt,
  }
}
