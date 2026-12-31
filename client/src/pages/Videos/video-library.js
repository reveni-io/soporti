import { VIDEO_FORMAT_NAMES } from '../../constants.js'

export const VIDEO_GROUPS = {
  IN_PROGRESS: { id: 'in-progress', title: 'In progress' },
  READY: { id: 'ready', title: 'Ready to watch' },
}

const READY_STATUS = 'ready'
const STOPPED_STATUSES = ['failed', 'cancelled']
const FORMAT_ORDER = Object.keys(VIDEO_FORMAT_NAMES)
const MARKS_RE = /\p{M}/gu
const NO_FORMATS = []

function isWatchable(video) {
  return video.previewVersion != null
}

export function videoGroup(video) {
  if (video.status === READY_STATUS) return VIDEO_GROUPS.READY
  if (STOPPED_STATUSES.includes(video.status) && isWatchable(video)) return VIDEO_GROUPS.READY

  return VIDEO_GROUPS.IN_PROGRESS
}

function normalize(text) {
  return text.normalize('NFD').replace(MARKS_RE, '').toLowerCase()
}

function matchesSearch(video, needle) {
  return [video.title, ...video.repos].some(value => normalize(value).includes(needle))
}

function findOriginal(video, videosById) {
  const parent = videosById.get(video.parentVideoId)

  return parent ? findOriginal(parent, videosById) : video
}

function collectVariantFormats(videos) {
  const videosById = new Map(videos.map(video => [video.id, video]))
  const formats = new Map()

  for (const video of videos) {
    const original = findOriginal(video, videosById)

    if (original === video || !isWatchable(video) || video.format === original.format) continue

    formats.set(original.id, new Set([...(formats.get(original.id) ?? []), video.format]))
  }

  return formats
}

function orderFormats(formats) {
  if (!formats) return NO_FORMATS

  return FORMAT_ORDER.filter(format => formats.has(format))
}

export function buildLibrary(videos, query) {
  const variantFormats = collectVariantFormats(videos)
  const needle = normalize(query.trim())
  const matches = needle ? videos.filter(video => matchesSearch(video, needle)) : videos

  return Object.values(VIDEO_GROUPS)
    .map(group => {
      const items = matches
        .filter(video => videoGroup(video) === group)
        .map(video => ({ video, alsoFormats: orderFormats(variantFormats.get(video.id)) }))

      return { ...group, items }
    })
    .filter(group => group.items.length > 0)
}
