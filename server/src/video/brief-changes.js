import { isNarrated } from './narration.js'

const STORYBOARD_FIELDS = ['idea', 'durationSeconds', 'audience', 'language', 'format', 'repos', 'path', 'attachments']
const NEXT_VERSION_FIELDS = ['pace', 'voiceover']
const BRIEF_FIELDS = [...STORYBOARD_FIELDS, ...NEXT_VERSION_FIELDS]

const COMPARED_VALUES = {
  repos: brief => [...brief.repos].sort(),
  path: brief => brief.path ?? null,
  attachments: brief => brief.attachments.map(attachmentKey).sort(),
  voiceover: brief => isNarrated(brief),
}

function attachmentKey(attachment) {
  return attachment.imageId ?? `${attachment.name}\n${attachment.text}`
}

function comparedValue(brief, field) {
  const read = COMPARED_VALUES[field]

  return JSON.stringify(read ? read(brief) : brief[field])
}

function hasNarration(storyboard) {
  return Boolean(storyboard?.scenes.some(scene => scene.narration?.trim()))
}

export function listBriefChanges(before, after) {
  return BRIEF_FIELDS.filter(field => comparedValue(before, field) !== comparedValue(after, field))
}

export function redraftsStoryboard(changes, { brief, storyboard }) {
  if (changes.some(field => STORYBOARD_FIELDS.includes(field))) return true

  return changes.includes('voiceover') && isNarrated(brief) && !hasNarration(storyboard)
}

export function listStoryboardBriefChanges(video) {
  if (!video.storyboard || !video.storyboardBrief) return []

  return listBriefChanges(video.storyboardBrief, video.brief)
}

function countKeys(attachments) {
  const counts = new Map()

  for (const attachment of attachments)
    counts.set(attachmentKey(attachment), (counts.get(attachmentKey(attachment)) ?? 0) + 1)

  return counts
}

function subtractAttachments(attachments, others) {
  const left = countKeys(others)

  return attachments.filter(attachment => {
    const key = attachmentKey(attachment)
    const count = left.get(key) ?? 0

    if (count === 0) return true

    left.set(key, count - 1)
    return false
  })
}

export function diffAttachments(before, after) {
  return {
    added: subtractAttachments(after.attachments, before.attachments),
    removed: subtractAttachments(before.attachments, after.attachments),
  }
}

export function diffRepos(before, after) {
  return {
    added: after.repos.filter(repo => !before.repos.includes(repo)),
    removed: before.repos.filter(repo => !after.repos.includes(repo)),
  }
}
