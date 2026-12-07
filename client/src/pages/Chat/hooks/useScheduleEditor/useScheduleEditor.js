import { useEffect, useRef, useState } from 'react'
import { deleteSchedule, updateSchedule } from '../../../../services/services.js'
import { draftFromSchedule, draftProblem, toScheduleInput } from '../../SchedulesView/schedule-draft.js'
import { ACTION_DELETE, ACTION_SAVE, useScheduleActions } from '../useScheduleActions/useScheduleActions.js'
import { useScheduleDraft } from '../useScheduleDraft/useScheduleDraft.js'

const SAVED_NOTICE_MS = 3_000
const SAVE_SHORTCUT_KEY = 's'

function isSaveShortcut(event) {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === SAVE_SHORTCUT_KEY
}

export function useScheduleEditor({ token, schedule, drafts, onLogout, onChanged, onDeleted }) {
  const { draft, isDirty, update, discard } = useScheduleDraft(drafts, schedule.id, draftFromSchedule(schedule))
  const actions = useScheduleActions({ token, schedule, onLogout, onChanged })
  const [isSavedNoticeVisible, setIsSavedNoticeVisible] = useState(false)
  const problem = draftProblem(draft)

  async function save() {
    if (!isDirty || problem) return false

    const isDone = await actions.perform(ACTION_SAVE, () => updateSchedule(token, schedule.id, toScheduleInput(draft)))
    if (!isDone) return false

    discard()
    setIsSavedNoticeVisible(true)
    return true
  }

  async function runNow() {
    if (isDirty && !(await save())) return

    await actions.runNow()
  }

  async function remove() {
    const isDone = await actions.perform(ACTION_DELETE, () => deleteSchedule(token, schedule.id), { reload: false })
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
    togglePaused: actions.togglePaused,
    remove,
    pending: actions.pending,
    error: actions.error,
    clearError: actions.clearError,
    isSavedNoticeVisible,
  }
}
