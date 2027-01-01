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
  isBlocked: false,
  notice: 'Change anything here and Soporti tells you what it has to redo.',
  saveLabel: 'Back to storyboard',
}
const REDRAFT_LABEL = 'Save and redo storyboard'
const KEEP_LABEL = 'Save'
const NO_VOICE_OUTCOME =
  'No voice is set up to read the voiceover now: turn the voiceover off to save, or ask an admin to set one up in /admin → Voice.'
const REDRAFT_OUTCOME = 'Saving redoes the storyboard.'
const KEEP_FOR_NEXT_VERSION_OUTCOME = 'The storyboard stays, and the next version uses it.'
const KEEP_FOR_VIDEO_OUTCOME = 'The storyboard stays, and the video uses it.'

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

function redraftKeepingVersion(version) {
  return `Saving redoes the storyboard; version ${version} of the video stays as it is.`
}

function changedNotice(names, outcome) {
  return `You changed ${names}. ${outcome}`
}

function describeOutcome(isRedraft, readyVersion) {
  if (isRedraft && readyVersion) return redraftKeepingVersion(readyVersion.version)
  if (isRedraft) return REDRAFT_OUTCOME
  if (readyVersion) return KEEP_FOR_NEXT_VERSION_OUTCOME

  return KEEP_FOR_VIDEO_OUTCOME
}

export function describeBriefEdit(video, brief, { lacksVoice = false } = {}) {
  const changes = listBriefChanges(video.brief, brief)

  if (changes.length === 0) return UNCHANGED

  const names = NAME_LIST.format(changes.map(field => FIELD_NAMES[field]))

  if (lacksVoice && brief.voiceover === true) {
    return {
      changes,
      isRedraft: false,
      isBlocked: true,
      notice: changedNotice(names, NO_VOICE_OUTCOME),
      saveLabel: KEEP_LABEL,
    }
  }

  const isRedraft = redraftsStoryboard(changes, { brief, storyboard: video.storyboard })
  const readyVersion = video.versions.find(version => version.status === VIDEO_READY_STATUS)

  return {
    changes,
    isRedraft,
    isBlocked: false,
    notice: changedNotice(names, describeOutcome(isRedraft, readyVersion)),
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
