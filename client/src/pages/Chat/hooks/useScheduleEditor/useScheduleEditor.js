import { useEffect, useRef, useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { deleteSchedule, runSchedule, setSchedulePaused, updateSchedule } from '../../../../services/services.js'
import { draftFromSchedule, draftProblem, toScheduleInput } from '../../SchedulesView/schedule-draft.js'
import { useScheduleDraft } from '../useScheduleDraft/useScheduleDraft.js'

const SAVED_NOTICE_MS = 3_000
const SAVE_SHORTCUT_KEY = 's'

export const ACTION_SAVE = 'save'
export const ACTION_RUN = 'run'
export const ACTION_PAUSE = 'pause'
export const ACTION_DELETE = 'delete'

function isSaveShortcut(event) {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === SAVE_SHORTCUT_KEY
}

export function useScheduleEditor({ token, schedule, drafts, onLogout, onChanged, onDeleted }) {
  const { draft, isDirty, update, discard } = useScheduleDraft(drafts, schedule.id, draftFromSchedule(schedule))
  const action = useSaveField(onLogout)
  const [pending, setPending] = useState(null)
  const [isSavedNoticeVisible, setIsSavedNoticeVisible] = useState(false)
  const problem = draftProblem(draft)

  async function perform(name, request) {
    setPending(name)
    const isDone = await action.save(request)
    if (isDone) await onChanged()
    setPending(null)
    return isDone
  }

  async function save() {
    if (!isDirty || problem) return false

    const isDone = await perform(ACTION_SAVE, () => updateSchedule(token, schedule.id, toScheduleInput(draft)))
    if (!isDone) return false

    discard()
    setIsSavedNoticeVisible(true)
    return true
  }

  async function runNow() {
    if (isDirty && !(await save())) return

    await perform(ACTION_RUN, () => runSchedule(token, schedule.id))
  }

  function togglePaused() {
    return perform(ACTION_PAUSE, () => setSchedulePaused(token, schedule.id, !schedule.paused))
  }

  async function remove() {
    setPending(ACTION_DELETE)
    const isDone = await action.save(() => deleteSchedule(token, schedule.id))
    setPending(null)
    if (!isDone) return

    discard()
    await onDeleted(schedule.id)
  }

  const saveRef = useRef(save)
  saveRef.current = save

  useEffect(() => {
    function handleKeyDown(event) {
      if (!isSaveShortcut(event)) return

      event.preventDefault()
      saveRef.current()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!isSavedNoticeVisible) return

    const timer = setTimeout(() => setIsSavedNoticeVisible(false), SAVED_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [isSavedNoticeVisible])

  return {
    draft,
    isDirty,
    problem,
    update,
    discard,
    save,
    runNow,
    togglePaused,
    remove,
    pending,
    error: action.error,
    clearError: action.clearError,
    isSavedNoticeVisible,
  }
}
