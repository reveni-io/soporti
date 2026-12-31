import { useEffect, useRef, useState } from 'react'
import { createVideo, editVideoBrief } from '../../../../services/services.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { useBriefSuggestion } from '../useBriefSuggestion/useBriefSuggestion.js'
import { DEFAULT_BRIEF } from '../../brief-options.js'
import { describeBriefEdit, listBriefChanges, toBriefFields } from '../../brief-edit.js'
import {
  ACTIVE_VIDEO_STATUSES,
  VIDEO_MAX_REPOS,
  VIDEO_STAGES,
  VIDEO_START_KINDS,
  VIDEO_STEPS,
} from '../../../../constants.js'

const NO_ERRORS = {}
const NO_CANDIDATES = []
const NO_FIELDS = []
const NO_REPO_MATCH = { candidates: NO_CANDIDATES, isNoRepoMatch: false }
const NO_SOURCE = { card: null, error: null }
const NOTHING_DEDUCED = { fields: {}, candidates: NO_CANDIDATES }
const FILLABLE_FIELDS = ['repos', 'path', 'audience', 'language', 'format', 'durationSeconds', 'pace']
const OPTION_FIELDS = new Set(['audience', 'language', 'format', 'durationSeconds', 'pace'])
const LINK_RE = /https?:\/\/\S+/
const LINKS_RE = /https?:\/\/\S+/g
const TOO_MANY_REPOS_ERROR = `Pick at most ${VIDEO_MAX_REPOS} repos, counting the pull request's.`
const SLASH = '/'
const NO_ATTACHMENTS = []
const NO_STEPS = []
const STORYBOARD_STEPS = [VIDEO_STEPS.STORYBOARD]
const PRODUCTION_STEPS = [VIDEO_STEPS.STORYBOARD, VIDEO_STEPS.VIDEO]
const BUSY_WARNINGS = {
  [VIDEO_STAGES.DRAFTING]: 'Soporti is drafting the storyboard. Save your changes once it is ready.',
  [VIDEO_STAGES.PRODUCTION]:
    'A version of the video is being made. Save your changes once it is ready, or stop it from the video.',
}

function hasNoRoomForSourceRepo(fields, card) {
  return Boolean(card?.repo) && !fields.repos.includes(card.repo) && fields.repos.length >= VIDEO_MAX_REPOS
}

function isPullRequest(card) {
  return card?.kind === VIDEO_START_KINDS.PULL_REQUEST
}

function validateBrief(fields, source) {
  const errors = {}

  if (source.error) errors.idea = source.error
  if (!fields.idea.trim()) errors.idea = 'Say what you want to show.'
  if (fields.repos.length === 0 && !isPullRequest(source.card)) errors.repos = 'Pick at least one repo.'
  if (hasNoRoomForSourceRepo(fields, source.card)) errors.repos = TOO_MANY_REPOS_ERROR

  return errors
}

function linksOf(idea) {
  return idea.match(LINKS_RE)?.join(' ') ?? null
}

function savedSourceRepo(savedBrief, idea) {
  if (!isPullRequest(savedBrief?.source)) return null
  if (linksOf(idea) !== linksOf(savedBrief.idea)) return null

  return savedBrief.source.repo
}

function reachableSteps(video) {
  if (!video) return NO_STEPS

  return video.stage === VIDEO_STAGES.PRODUCTION ? PRODUCTION_STEPS : STORYBOARD_STEPS
}

function findBusyWarning(video) {
  if (!video || !ACTIVE_VIDEO_STATUSES.includes(video.status)) return null

  return BUSY_WARNINGS[video.stage]
}

function hasErrors(errors) {
  return Object.keys(errors).length > 0
}

function toSource(answer) {
  return { card: answer.source, error: answer.sourceError }
}

function answerOfSource(source) {
  return { suggestion: null, source: source.card, sourceError: source.error }
}

function tickSourceRepo(fields, card) {
  if (!card?.repo || fields.repos.includes(card.repo)) return fields
  if (hasNoRoomForSourceRepo(fields, card)) return fields

  return { ...fields, repos: [card.repo, ...fields.repos] }
}

function applyAnswerToFields(fields, answer, touched) {
  const filled = fillIn(fields, touched, answer.suggestion ?? NOTHING_DEDUCED)

  return tickSourceRepo(filled, answer.source)
}

function toBriefAttachment({ name, text, imageId }) {
  return imageId ? { name, imageId } : { name, text }
}

function trimEdgeSlashes(path) {
  let start = 0
  let end = path.length

  while (start < end && path[start] === SLASH) start++
  while (end > start && path[end - 1] === SLASH) end--

  return path.slice(start, end)
}

function buildBrief(fields, attachments) {
  return {
    idea: fields.idea.trim(),
    repos: fields.repos,
    path: trimEdgeSlashes(fields.path.trim()) || null,
    audience: fields.audience,
    language: fields.language,
    format: fields.format,
    durationSeconds: fields.durationSeconds,
    pace: fields.pace,
    attachments: attachments.map(toBriefAttachment),
    voiceover: fields.voiceover,
  }
}

function toggle(list, item) {
  return list.includes(item) ? list.filter(entry => entry !== item) : [...list, item]
}

function fillIn(fields, touched, suggestion) {
  const filled = { ...fields }

  for (const field of FILLABLE_FIELDS) {
    if (!touched.has(field)) filled[field] = suggestion.fields[field] ?? DEFAULT_BRIEF[field]
  }

  return filled
}

function describeRepoMatch(touched, suggestion) {
  if (touched.has('repos')) return { candidates: NO_CANDIDATES, isNoRepoMatch: false }

  const isNoRepoMatch = !suggestion.fields.repos && suggestion.candidates.length === 0

  return { candidates: suggestion.candidates, isNoRepoMatch }
}

function filledInOptions(touched, suggestion) {
  return Object.keys(suggestion.fields).filter(field => OPTION_FIELDS.has(field) && !touched.has(field))
}

export function useBriefForm({
  token,
  onLogout,
  onSaved,
  video = null,
  attachments = NO_ATTACHMENTS,
  speechReady = null,
}) {
  const savedBrief = video?.brief ?? null
  const [fields, setFields] = useState(() => (savedBrief ? toBriefFields(savedBrief) : DEFAULT_BRIEF))
  const [isAttempted, setIsAttempted] = useState(false)
  const [isSettling, setIsSettling] = useState(false)
  const [repoMatch, setRepoMatch] = useState(NO_REPO_MATCH)
  const [filledOptions, setFilledOptions] = useState(NO_FIELDS)
  const [source, setSource] = useState(NO_SOURCE)
  const fieldsRef = useRef(fields)
  const touchedRef = useRef(new Set())
  const isLinkPastedRef = useRef(false)
  const isMountedRef = useRef(true)
  const linksRef = useRef(null)
  const sourceRef = useRef(NO_SOURCE)
  const { saving, error, save } = useSaveField(onLogout)
  const suggestion = useBriefSuggestion({ token, onLogout, onAnswer: applyAnswer })

  const errors = isAttempted ? validateBrief(fields, source) : NO_ERRORS

  useEffect(() => {
    fieldsRef.current = fields
  }, [fields])

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  function updateSource(next) {
    sourceRef.current = next
    setSource(next)
  }

  function applyAnswer(answer) {
    const touched = touchedRef.current
    const current = answer ?? answerOfSource(sourceRef.current)
    const next = current.suggestion

    updateSource(toSource(current))
    setFields(previous => applyAnswerToFields(previous, current, touched))

    if (!next) return

    setRepoMatch(describeRepoMatch(touched, next))
    setFilledOptions(filledInOptions(touched, next))
  }

  function touch(name) {
    touchedRef.current.add(name)
    setFilledOptions(previous => previous.filter(field => field !== name))

    if (name === 'repos') setRepoMatch(previous => ({ ...previous, isNoRepoMatch: false }))
  }

  function forgetSourceOfOtherLinks(links) {
    if (links === linksRef.current) return

    linksRef.current = links
    updateSource(NO_SOURCE)
  }

  function setIdea(idea) {
    const isImmediate = isLinkPastedRef.current

    isLinkPastedRef.current = false

    setFields(previous => ({ ...previous, idea }))
    setRepoMatch(NO_REPO_MATCH)
    setFilledOptions(NO_FIELDS)
    forgetSourceOfOtherLinks(linksOf(idea))

    if (!savedBrief) suggestion.request(idea, { isImmediate })
  }

  function pasteIdea(text) {
    isLinkPastedRef.current = LINK_RE.test(text)
  }

  function setField(name, value) {
    touch(name)
    setFields(previous => ({ ...previous, [name]: value }))
  }

  function toggleRepo(fullName) {
    const card = sourceRef.current.card

    touch('repos')
    setFields(previous => tickSourceRepo({ ...previous, repos: toggle(previous.repos, fullName) }, card))
  }

  async function settleFields() {
    setIsSettling(true)

    const settled = await suggestion.settle()

    setIsSettling(false)

    const current = settled ?? answerOfSource(sourceRef.current)
    const brief = applyAnswerToFields(fieldsRef.current, current, touchedRef.current)

    return { brief, settledSource: toSource(current) }
  }

  async function saveEdit(files) {
    const brief = buildBrief(fields, files)

    if (hasErrors(validateBrief(fields, NO_SOURCE))) return
    if (listBriefChanges(savedBrief, brief).length === 0) return onSaved(video)

    await save(async () => {
      const { video: saved } = await editVideoBrief(token, video.id, brief)

      onSaved(saved)
    })
  }

  async function submit(files) {
    setIsAttempted(true)

    if (savedBrief) return saveEdit(files)

    const { brief, settledSource } = await settleFields()

    if (!isMountedRef.current) return
    if (hasErrors(validateBrief(brief, settledSource))) return

    await save(async () => {
      const { video: created } = await createVideo(token, buildBrief(brief, files))

      onSaved(created)
    })
  }

  const edit = video
    ? describeBriefEdit(video, buildBrief(fields, attachments), { lacksVoice: speechReady === false })
    : null

  return {
    fields,
    errors,
    submitting: saving || isSettling,
    isSaving: saving,
    error,
    candidates: repoMatch.candidates,
    isNoRepoMatch: repoMatch.isNoRepoMatch,
    isFilling: suggestion.isPending,
    isFilledIn: filledOptions.length > 0,
    source,
    ideaError: errors.idea ?? source.error,
    lockedRepo: source.card?.repo ?? savedSourceRepo(savedBrief, fields.idea),
    steps: reachableSteps(video),
    busyWarning: findBusyWarning(video),
    edit,
    saveLabel: edit?.saveLabel ?? null,
    isSaveBlocked: edit?.isBlocked === true,
    canSpeak: speechReady === true || savedBrief?.voiceover === true,
    savedStep: video ? VIDEO_STEPS.STORYBOARD : null,
    setIdea,
    pasteIdea,
    setField,
    toggleRepo,
    submit,
  }
}
