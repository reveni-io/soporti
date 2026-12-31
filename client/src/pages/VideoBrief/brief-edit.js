import { VIDEO_READY_STATUS } from '../../constants.js'

const STORYBOARD_FIELDS = ['idea', 'durationSeconds', 'audience', 'language', 'format', 'repos', 'path', 'attachments']
const NEXT_VERSION_FIELDS = ['pace', 'voiceover']
const BRIEF_FIELDS = [...STORYBOARD_FIELDS, ...NEXT_VERSION_FIELDS]
const FIELD_NAMES = {
  idea: 'the idea',
  durationSeconds: 'the length',
  audience: 'the audience',
  language: 'the language',
  format: 'the format',
  repos: 'the repos',
  path: 'the folder',
  attachments: 'the files',
  pace: 'the pace',
  voiceover: 'the voiceover',
}
const NAME_LIST = new Intl.ListFormat('en-GB', { type: 'conjunction' })
const UNCHANGED = {
  changes: [],
  isRedraft: false,
  notice: 'Change anything here and Soporti tells you what it has to redo.',
  saveLabel: 'Back to storyboard',
}
const REDRAFT_LABEL = 'Save and redo storyboard'
const KEEP_LABEL = 'Save'

const COMPARED_VALUES = {
  repos: brief => [...brief.repos].sort(),
  path: brief => brief.path ?? null,
  attachments: brief => brief.attachments.map(attachmentKey).sort(),
  voiceover: brief => brief.voiceover === true,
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

  return changes.includes('voiceover') && brief.voiceover === true && !hasNarration(storyboard)
}

function describeOutcome(isRedraft, readyVersion) {
  if (isRedraft && readyVersion) {
    return `Saving redoes the storyboard; version ${readyVersion.version} of the video stays as it is.`
  }
  if (isRedraft) return 'Saving redoes the storyboard.'
  if (readyVersion) return 'The storyboard stays, and the next version uses it.'

  return 'The storyboard stays, and the video uses it.'
}

export function describeBriefEdit(video, brief) {
  const changes = listBriefChanges(video.brief, brief)

  if (changes.length === 0) return UNCHANGED

  const isRedraft = redraftsStoryboard(changes, { brief, storyboard: video.storyboard })
  const readyVersion = video.versions.find(version => version.status === VIDEO_READY_STATUS)
  const names = NAME_LIST.format(changes.map(field => FIELD_NAMES[field]))

  return {
    changes,
    isRedraft,
    notice: `You changed ${names}. ${describeOutcome(isRedraft, readyVersion)}`,
    saveLabel: isRedraft ? REDRAFT_LABEL : KEEP_LABEL,
  }
}

export function toBriefFields(brief) {
  return {
    idea: brief.idea,
    repos: brief.repos,
    path: brief.path ?? '',
    audience: brief.audience,
    language: brief.language,
    format: brief.format,
    durationSeconds: brief.durationSeconds,
    pace: brief.pace,
    voiceover: brief.voiceover === true,
  }
}
