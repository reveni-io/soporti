import { useEffect, useRef, useState } from 'react'
import { createVideo } from '../../../../services/services.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { useBriefSuggestion } from '../useBriefSuggestion/useBriefSuggestion.js'
import { DEFAULT_BRIEF } from '../../brief-options.js'
import { VIDEO_MAX_REPOS } from '../../../../constants.js'

const NO_ERRORS = {}
const NO_CANDIDATES = []
const NO_FIELDS = []
const NO_REPO_MATCH = { candidates: NO_CANDIDATES, isNoRepoMatch: false }
const NO_SOURCE = { pullRequest: null, error: null }
const NOTHING_DEDUCED = { fields: {}, candidates: NO_CANDIDATES }
const FILLABLE_FIELDS = ['repos', 'path', 'audience', 'language', 'format', 'durationSeconds', 'pace']
const OPTION_FIELDS = new Set(['audience', 'language', 'format', 'durationSeconds', 'pace'])
const LINK_RE = /https?:\/\/\S+/
const LINKS_RE = /https?:\/\/\S+/g
const TOO_MANY_REPOS_ERROR = `Pick at most ${VIDEO_MAX_REPOS} repos, counting the pull request's.`

function hasNoRoomForSourceRepo(fields, card) {
  return Boolean(card?.repo) && !fields.repos.includes(card.repo) && fields.repos.length >= VIDEO_MAX_REPOS
}

function validateBrief(fields, source) {
  const errors = {}

  if (source.error) errors.idea = source.error
  if (!fields.idea.trim()) errors.idea = 'Say what you want to show.'
  if (fields.repos.length === 0 && !source.pullRequest) errors.repos = 'Pick at least one repo.'
  if (hasNoRoomForSourceRepo(fields, source.pullRequest)) errors.repos = TOO_MANY_REPOS_ERROR

  return errors
}

function linksOf(idea) {
  return idea.match(LINKS_RE)?.join(' ') ?? null
}

function toSource(answer) {
  return { pullRequest: answer.source, error: answer.sourceError }
}

function answerOfSource(source) {
  return { suggestion: null, source: source.pullRequest, sourceError: source.error }
}

function tickSourceRepo(fields, card, unticked) {
  if (!card?.repo || fields.repos.includes(card.repo) || unticked.has(card.repo)) return fields
  if (hasNoRoomForSourceRepo(fields, card)) return fields

  return { ...fields, repos: [card.repo, ...fields.repos] }
}

function applyAnswerToFields(fields, answer, { touched, unticked }) {
  const filled = fillIn(fields, touched, answer.suggestion ?? NOTHING_DEDUCED)

  return tickSourceRepo(filled, answer.source, unticked)
}

function rememberUntick(unticked, fullName, isTicked) {
  if (isTicked) {
    unticked.add(fullName)
    return
  }

  unticked.delete(fullName)
}

function toBriefAttachment({ name, text, imageId }) {
  return imageId ? { name, imageId } : { name, text }
}

function buildBrief(fields, attachments) {
  return {
    idea: fields.idea.trim(),
    repos: fields.repos,
    path: fields.path.trim() || null,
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

export function useBriefForm({ token, onLogout, onCreated }) {
  const [fields, setFields] = useState(DEFAULT_BRIEF)
  const [isAttempted, setIsAttempted] = useState(false)
  const [isSettling, setIsSettling] = useState(false)
  const [repoMatch, setRepoMatch] = useState(NO_REPO_MATCH)
  const [isFilledIn, setIsFilledIn] = useState(false)
  const [source, setSource] = useState(NO_SOURCE)
  const touchedRef = useRef(new Set())
  const untickedRef = useRef(new Set())
  const isLinkPastedRef = useRef(false)
  const isMountedRef = useRef(true)
  const linksRef = useRef(null)
  const sourceRef = useRef(NO_SOURCE)
  const { saving, error, save } = useSaveField(onLogout)
  const suggestion = useBriefSuggestion({ token, onLogout, onAnswer: applyAnswer })

  const errors = isAttempted ? validateBrief(fields, source) : NO_ERRORS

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
    setFields(previous => applyAnswerToFields(previous, current, { touched, unticked: untickedRef.current }))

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
    setIsFilledIn(false)
    forgetSourceOfOtherLinks(linksOf(idea))
    suggestion.request(idea, { isImmediate })
  }

  function pasteIdea(text) {
    isLinkPastedRef.current = LINK_RE.test(text)
  }

  function setField(name, value) {
    touch(name)
    setFields(previous => ({ ...previous, [name]: value }))
  }

  function toggleRepo(fullName) {
    touch('repos')
    rememberUntick(untickedRef.current, fullName, fields.repos.includes(fullName))
    setFields(previous => ({ ...previous, repos: toggle(previous.repos, fullName) }))
  }

  async function settleFields() {
    setIsSettling(true)

    const settled = await suggestion.settle()

    setIsSettling(false)

    const current = settled ?? answerOfSource(sourceRef.current)
    const brief = applyAnswerToFields(fields, current, { touched: touchedRef.current, unticked: untickedRef.current })

    return { brief, settledSource: toSource(current) }
  }

  async function submit(attachments) {
    setIsAttempted(true)
    const { brief, settledSource } = await settleFields()

    if (!isMountedRef.current) return
    if (Object.keys(validateBrief(brief, settledSource)).length > 0) return

    await save(async () => {
      const { video } = await createVideo(token, buildBrief(brief, attachments))

      onCreated(video)
    })
  }

  return {
    fields,
    errors,
    submitting: saving || isSettling,
    isCreating: saving,
    error,
    candidates: repoMatch.candidates,
    isNoRepoMatch: repoMatch.isNoRepoMatch,
    isFilling: suggestion.isPending,
    isFilledIn,
    source,
    setIdea,
    pasteIdea,
    setField,
    toggleRepo,
    submit,
  }
}
