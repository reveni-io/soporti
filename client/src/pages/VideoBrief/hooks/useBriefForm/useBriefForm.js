import { useEffect, useRef, useState } from 'react'
import { createVideo } from '../../../../services/services.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { useBriefSuggestion } from '../useBriefSuggestion/useBriefSuggestion.js'
import { DEFAULT_BRIEF } from '../../brief-options.js'

const NO_ERRORS = {}
const NO_CANDIDATES = []
const NO_FIELDS = []
const NO_REPO_MATCH = { candidates: NO_CANDIDATES, isNoRepoMatch: false }
const NOTHING_DEDUCED = { fields: {}, candidates: NO_CANDIDATES }
const FILLABLE_FIELDS = ['repos', 'path', 'audience', 'language', 'format', 'durationSeconds', 'pace']
const OPTION_FIELDS = new Set(['audience', 'language', 'format', 'durationSeconds', 'pace'])
const LINK_RE = /https?:\/\/\S+/

function validateBrief(fields) {
  const errors = {}
  if (!fields.idea.trim()) errors.idea = 'Say what you want to show.'
  if (fields.repos.length === 0) errors.repos = 'Pick at least one repo.'

  return errors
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
  const [filledOptions, setFilledOptions] = useState(NO_FIELDS)
  const touchedRef = useRef(new Set())
  const isLinkPastedRef = useRef(false)
  const isMountedRef = useRef(true)
  const { saving, error, save } = useSaveField(onLogout)
  const suggestion = useBriefSuggestion({ token, onLogout, onSuggestion: applySuggestion })

  const errors = isAttempted ? validateBrief(fields) : NO_ERRORS

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  function applySuggestion(next) {
    const touched = touchedRef.current

    if (!next) {
      setFields(previous => fillIn(previous, touched, NOTHING_DEDUCED))
      return
    }

    setFields(previous => fillIn(previous, touched, next))
    setRepoMatch(describeRepoMatch(touched, next))
    setFilledOptions(filledInOptions(touched, next))
  }

  function touch(name) {
    touchedRef.current.add(name)
    setFilledOptions(previous => previous.filter(field => field !== name))

    if (name === 'repos') setRepoMatch(previous => ({ ...previous, isNoRepoMatch: false }))
  }

  function setIdea(idea) {
    const isImmediate = isLinkPastedRef.current

    isLinkPastedRef.current = false

    setFields(previous => ({ ...previous, idea }))
    setRepoMatch(NO_REPO_MATCH)
    setFilledOptions(NO_FIELDS)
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
    setFields(previous => ({ ...previous, repos: toggle(previous.repos, fullName) }))
  }

  async function settleFields() {
    setIsSettling(true)

    const settled = await suggestion.settle()

    setIsSettling(false)

    return fillIn(fields, touchedRef.current, settled ?? NOTHING_DEDUCED)
  }

  async function submit(attachments) {
    setIsAttempted(true)

    const brief = await settleFields()

    if (!isMountedRef.current) return
    if (Object.keys(validateBrief(brief)).length > 0) return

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
    isFilledIn: filledOptions.length > 0,
    setIdea,
    pasteIdea,
    setField,
    toggleRepo,
    submit,
  }
}
