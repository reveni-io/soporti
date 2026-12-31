export const VERSION_STATUSES = {
  QUEUED: 'queued',
  RUNNING: 'running',
  READY: 'ready',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
}

export const VERSION_PHASES = { VOICE: 'voice', PREPARING: 'preparing', COMPOSING: 'composing', READY: 'ready' }

const MINUTES_PER_QUEUED_VIDEO = 15
const SLUG_SEPARATOR_RE = /[^a-z0-9]+/g
const SLUG_EDGES_RE = /^-+|-+$/g
const DEFAULT_FILE_NAME = 'video'

const ACTIVE_STATUSES = [VERSION_STATUSES.QUEUED, VERSION_STATUSES.RUNNING]

export function isComposing(version) {
  return ACTIVE_STATUSES.includes(version.status)
}

export function isExporting(version) {
  return ACTIVE_STATUSES.includes(version.export?.status)
}

export function estimateQueueMinutes(queuePosition) {
  return queuePosition * MINUTES_PER_QUEUED_VIDEO
}

function fileStem(title, version) {
  const slug = title.toLowerCase().replace(SLUG_SEPARATOR_RE, '-').replace(SLUG_EDGES_RE, '')

  return `${slug || DEFAULT_FILE_NAME}-v${version}`
}

export function videoFileName(title, version) {
  return `${fileStem(title, version)}.mp4`
}

export function subtitlesFileName(title, version) {
  return `${fileStem(title, version)}.srt`
}
