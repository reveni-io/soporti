import { useEffect, useRef, useState } from 'react'
import { isUnauthorized, saveStoryboard } from '../../../../services/services.js'
import { toEditableScenes, toStoryboardEdit, totalSeconds } from '../../storyboard-edits.js'
import { STORYBOARD_SAVE_STATUS, VIDEO_STAGES } from '../../../../constants.js'

const SAVE_DELAY_MS = 800

export function useStoryboardEditor({ token, video, onVideo, onLogout }) {
  const [draft, setDraft] = useState(null)
  const [status, setStatus] = useState(STORYBOARD_SAVE_STATUS.IDLE)
  const [error, setError] = useState(null)
  const [isBusy, setBusy] = useState(false)
  const pending = useRef(null)
  const inFlight = useRef(null)
  const timer = useRef(null)
  const latestSave = useRef(null)
  const editable = useRef(false)
  const acting = useRef(false)

  const isEditable = video?.stage === VIDEO_STAGES.STORYBOARD && Boolean(video.storyboard)
  const saved = video?.storyboard ? toEditableScenes(video.storyboard) : []
  const scenes = isEditable && draft ? draft : saved
  const durationSeconds = video?.storyboard ? totalSeconds(scenes) : video?.brief.durationSeconds

  editable.current = isEditable

  async function send(next) {
    try {
      const result = await saveStoryboard(token, video.id, toStoryboardEdit(next))

      if (pending.current) return true

      setDraft(null)
      onVideo(result.video)
      setStatus(STORYBOARD_SAVE_STATUS.SAVED)
      return true
    } catch (err) {
      return fail(err, next)
    }
  }

  function fail(err, next) {
    if (isUnauthorized(err)) {
      onLogout?.()
      return false
    }

    if (!editable.current) return false

    pending.current = pending.current ?? next
    setError(err.message)
    setStatus(STORYBOARD_SAVE_STATUS.FAILED)
    return false
  }

  function sendPending() {
    const next = pending.current

    if (!next) return true

    pending.current = null
    setError(null)
    setStatus(STORYBOARD_SAVE_STATUS.SAVING)
    return send(next)
  }

  function save() {
    clearTimeout(timer.current)
    timer.current = null
    inFlight.current = Promise.resolve(inFlight.current).then(sendPending)

    return inFlight.current
  }

  async function saveThen(action) {
    if (acting.current) return false

    acting.current = true
    setBusy(true)

    try {
      if (!(await save())) return false

      return await action()
    } finally {
      acting.current = false
      setBusy(false)
    }
  }

  latestSave.current = save

  function edit(change) {
    if (!isEditable || acting.current) return

    const next = change(scenes)

    if (next === scenes) return

    setDraft(next)
    setStatus(STORYBOARD_SAVE_STATUS.SAVING)
    pending.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => latestSave.current(), SAVE_DELAY_MS)
  }

  useEffect(() => {
    if (isEditable) return

    clearTimeout(timer.current)
    timer.current = null
    pending.current = null
    setDraft(null)
    setError(null)
    setStatus(STORYBOARD_SAVE_STATUS.IDLE)
  }, [isEditable])

  useEffect(() => {
    return () => {
      if (timer.current || pending.current) latestSave.current()
    }
  }, [])

  return { scenes, durationSeconds, isEditable, isBusy, status, error, edit, flush: save, saveThen }
}
