import { deleteSchedule, updateSchedule } from '../../../../services/services.js'
import { draftFromSchedule, draftProblem, toScheduleInput } from '../../SchedulesView/schedule-draft.js'
import { useSaveShortcut } from '../useSaveShortcut/useSaveShortcut.js'
import { useSavedNotice } from '../useSavedNotice/useSavedNotice.js'
import { ACTION_DELETE, ACTION_SAVE, useScheduleActions } from '../useScheduleActions/useScheduleActions.js'
import { useScheduleDraft } from '../useScheduleDraft/useScheduleDraft.js'

export function useScheduleEditor({ token, schedule, drafts, onLogout, onChanged, onDeleted }) {
  const { draft, isDirty, update, discard } = useScheduleDraft(drafts, schedule.id, draftFromSchedule(schedule))
  const actions = useScheduleActions({ token, schedule, onLogout, onChanged })
  const savedNotice = useSavedNotice()
  const problem = draftProblem(draft)

  async function save() {
    if (!isDirty || problem) return false

    const isDone = await actions.perform(ACTION_SAVE, () => updateSchedule(token, schedule.id, toScheduleInput(draft)))
    if (!isDone) return false

    discard()
    savedNotice.show()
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

  useSaveShortcut(save)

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
    isSavedNoticeVisible: savedNotice.isVisible,
  }
}
