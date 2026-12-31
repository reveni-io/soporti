import { listRepos } from '../github/client.js'
import { findOwnedAttachmentImageIds, getAttachmentImages } from '../db/attachment-images.js'
import { isValidAttachmentName } from '../documents/attachments.js'
import { findIdeaSource, resolveIdeaSource } from './idea-source.js'
import {
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_REPOS,
  MIN_VIDEO_DURATION_SECONDS,
  UUID_RE,
  VIDEO_BRIEF_CHOICES,
  VIDEO_SOURCE_PULL_REQUEST,
} from '../constants.js'

const MAX_IDEA_LENGTH = 4000
const MAX_PATH_LENGTH = 300
const MAX_ATTACHMENTS = 5
const MAX_DOCUMENT_CHARS = 20_000
const MAX_TITLE_LENGTH = 80
const ELLIPSIS = '…'
const SLASH = '/'
const INVALID_PATH_ERROR = 'The folder must be a path inside the repo, like "apps/dashboard/src".'
const INVALID_VOICEOVER_ERROR = '"voiceover" must be true or false.'
const PATH_RE = /^[\w.-]+(\/[\w.-]+)*$/
const DOT_SEGMENT_RE = /(^|\/)\.{1,2}(\/|$)/
const WHITESPACE_RE = /\s+/g

function trimmedString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function parseIdea(value) {
  const idea = trimmedString(value)
  if (!idea) return { error: 'Describe the idea of the video.' }
  if (idea.length > MAX_IDEA_LENGTH) return { error: `The idea is too long (max ${MAX_IDEA_LENGTH} characters).` }

  return { value: idea }
}

function parseRepoList(value, { isRequired }) {
  if (value === undefined && !isRequired) return { value: [] }
  if (!Array.isArray(value) || (isRequired && value.length === 0)) return { error: 'Pick at least one repo.' }
  if (value.length > MAX_VIDEO_REPOS) return { error: `Pick at most ${MAX_VIDEO_REPOS} repos.` }

  return { value: [...new Set(value.map(trimmedString))] }
}

function checkReposAvailable(repos, { availableRepos, keptRepos }) {
  const available = new Set(availableRepos)
  const unavailable = repos.find(repo => !available.has(repo) && !keptRepos.has(repo))

  if (unavailable !== undefined) return { error: `The repo ${unavailable || '(empty)'} is not available.` }

  return { value: repos }
}

function trimEdgeSlashes(path) {
  let start = 0
  let end = path.length

  while (start < end && path[start] === SLASH) start++
  while (end > start && path[end - 1] === SLASH) end--

  return path.slice(start, end)
}

export function parsePath(value) {
  if (value === undefined || value === null) return { value: null }
  if (typeof value !== 'string') return { error: 'The folder must be a path inside the repo.' }
  if (value.length > MAX_PATH_LENGTH) return { error: INVALID_PATH_ERROR }

  const path = trimEdgeSlashes(value.trim())
  if (!path) return { value: null }
  if (!PATH_RE.test(path) || DOT_SEGMENT_RE.test(path)) return { error: INVALID_PATH_ERROR }

  return { value: path }
}

export function parseDuration(value) {
  if (!Number.isInteger(value) || value < MIN_VIDEO_DURATION_SECONDS || value > MAX_VIDEO_DURATION_SECONDS) {
    return {
      error: `"durationSeconds" must be a whole number of seconds from ${MIN_VIDEO_DURATION_SECONDS} to ${MAX_VIDEO_DURATION_SECONDS}.`,
    }
  }

  return { value }
}

function parseVoiceover(value) {
  if (value === undefined) return { value: false }
  if (typeof value !== 'boolean') return { error: INVALID_VOICEOVER_ERROR }

  return { value }
}

function parseChoices(brief) {
  const value = {}

  for (const [field, options] of Object.entries(VIDEO_BRIEF_CHOICES)) {
    if (!options.includes(brief[field])) return { error: `"${field}" must be one of: ${options.join(', ')}.` }

    value[field] = brief[field]
  }

  return { value }
}

function parseAttachment(item) {
  const name = trimmedString(item?.name)
  const text = trimmedString(item?.text)
  const imageId = trimmedString(item?.imageId)

  if (!isValidAttachmentName(name)) return { error: 'Each attachment needs a valid file name.' }
  if (imageId) {
    return UUID_RE.test(imageId) ? { value: { name, imageId } } : { error: `"${name}" has an invalid image ID.` }
  }
  if (!text) return { error: `"${name}" needs its extracted text or an image ID.` }

  return { value: { name, text: text.slice(0, MAX_DOCUMENT_CHARS) } }
}

async function findMissingImage(attachments, { userId, keptImageIds }) {
  const images = attachments.filter(attachment => attachment.imageId && !keptImageIds.has(attachment.imageId))
  const owned = await findOwnedAttachmentImageIds(
    images.map(image => image.imageId),
    userId
  )

  return images.find(image => !owned.has(image.imageId)) ?? null
}

export async function parseAttachments(value, { userId, keptImageIds = new Set() }) {
  if (value === undefined || value === null) return { value: [] }
  if (!Array.isArray(value)) return { error: 'Attachments must be a list.' }
  if (value.length > MAX_ATTACHMENTS) return { error: `Attach at most ${MAX_ATTACHMENTS} files.` }

  const parsed = value.map(parseAttachment)
  const invalid = parsed.find(attachment => attachment.error)
  if (invalid) return invalid

  const attachments = parsed.map(attachment => attachment.value)
  const missing = await findMissingImage(attachments, { userId, keptImageIds })
  if (missing) return { error: `The image "${missing.name}" is no longer available. Attach it again.` }

  return { value: attachments }
}

function addSourceRepo(repos, { repo }) {
  if (!repo || repos.includes(repo)) return repos

  return [repo, ...repos]
}

function withSourceRepo(repos, { value, title }) {
  if (!value) return { value: null, repos, title: null }

  const withRepo = addSourceRepo(repos, value)

  if (withRepo.length > MAX_VIDEO_REPOS)
    return { error: `Pick at most ${MAX_VIDEO_REPOS} repos, counting the pull request's.` }

  return { value, repos: withRepo, title }
}

async function parseSource(found, { repos, readableRepos }) {
  if (!found) return { value: null, repos, title: null }

  const resolved = await resolveIdeaSource(found, readableRepos)

  if (resolved.error) return resolved

  return withSourceRepo(repos, resolved)
}

function sourceOf(idea, found, { repos, readableRepos, savedBrief }) {
  if (savedBrief?.idea === idea) return withSourceRepo(repos, { value: savedBrief.source ?? null, title: null })

  return parseSource(found, { repos, readableRepos })
}

function parseSyncFields(brief) {
  const idea = parseIdea(brief.idea)
  if (idea.error) return idea

  const path = parsePath(brief.path)
  if (path.error) return path

  const choices = parseChoices(brief)
  if (choices.error) return choices

  const durationSeconds = parseDuration(brief.durationSeconds)
  if (durationSeconds.error) return durationSeconds

  const voiceover = parseVoiceover(brief.voiceover)
  if (voiceover.error) return voiceover

  return {
    value: {
      idea: idea.value,
      path: path.value,
      durationSeconds: durationSeconds.value,
      ...choices.value,
      voiceover: voiceover.value,
    },
  }
}

export async function parseBrief(
  brief,
  userId,
  { keptImageIds = new Set(), keptRepos = new Set(), savedBrief = null } = {}
) {
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) return { error: 'A "brief" object is required.' }

  const fields = parseSyncFields(brief)
  if (fields.error) return fields

  const attachments = await parseAttachments(brief.attachments, { userId, keptImageIds })
  if (attachments.error) return attachments

  const { idea, path, audience, language, format, durationSeconds, pace, voiceover } = fields.value
  const found = await findIdeaSource(idea)
  const repoList = parseRepoList(brief.repos, { isRequired: found?.kind !== VIDEO_SOURCE_PULL_REQUEST })

  if (repoList.error) return repoList

  const availableRepos = (await listRepos()).map(repo => repo.fullName)
  const repos = checkReposAvailable(repoList.value, { availableRepos, keptRepos })

  if (repos.error) return repos

  const readableRepos = [...availableRepos, ...keptRepos]
  const source = await sourceOf(idea, found, { repos: repos.value, readableRepos, savedBrief })

  if (source.error) return source

  return {
    value: {
      idea,
      repos: source.repos,
      path,
      audience,
      language,
      format,
      durationSeconds,
      pace,
      attachments: attachments.value,
      voiceover,
      source: source.value,
    },
    sourceTitle: source.title,
  }
}

export function briefTitle(brief, sourceTitle = null) {
  const firstLine = (sourceTitle ?? brief.idea.split('\n')[0]).replace(WHITESPACE_RE, ' ').trim()

  if (firstLine.length <= MAX_TITLE_LENGTH) return firstLine

  return `${firstLine.slice(0, MAX_TITLE_LENGTH - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`
}

export function attachmentImageIds(attachments) {
  return attachments.filter(attachment => attachment.imageId).map(attachment => attachment.imageId)
}

export function briefImageIds(brief) {
  return attachmentImageIds(brief.attachments)
}

export async function loadAttachmentImages(attachments, userId) {
  const ids = [...new Set(attachmentImageIds(attachments))]
  const stored = await getAttachmentImages(ids, userId)

  return ids.filter(id => stored.has(id)).map(id => ({ id, image: stored.get(id) }))
}
