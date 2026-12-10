import {
  deleteBotRoutine,
  runBotRoutine,
  setBotRoutinePaused,
  updateBotRoutine,
} from '../../../../services/services.js'
import {
  draftFromRoutine,
  isRoutineDraftChanged,
  routineDraftProblem,
  toRoutineInput,
} from '../../RoutinesView/routine-draft.js'
import { usePendingActions } from '../usePendingActions/usePendingActions.js'
import { useSaveShortcut } from '../useSaveShortcut/useSaveShortcut.js'
import { useSavedNotice } from '../useSavedNotice/useSavedNotice.js'
import { ACTION_DELETE, ACTION_PAUSE, ACTION_RUN, ACTION_SAVE } from '../useScheduleActions/useScheduleActions.js'
import { useScheduleDraft } from '../useScheduleDraft/useScheduleDraft.js'

export function useRoutineEditor({ token, botId, routine, drafts, onLogout, onChanged, onDeleted }) {
  const { draft, isDirty, update, discard } = useScheduleDraft(
    drafts,
    routine.id,
    draftFromRoutine(routine),
    isRoutineDraftChanged
  )
  const actions = usePendingActions({ onLogout, onChanged })
  const savedNotice = useSavedNotice()
  const problem = routineDraftProblem(draft)

  async function save() {
    if (!isDirty || problem) return false

    const input = toRoutineInput(draft)
    const isDone = await actions.perform(ACTION_SAVE, () => updateBotRoutine(token, botId, routine.id, input))
    if (!isDone) return false

    discard()
    savedNotice.show()
    return true
  }

  async function runNow() {
    if (isDirty && !(await save())) return

    await actions.perform(ACTION_RUN, () => runBotRoutine(token, botId, routine.id))
  }

  function togglePaused() {
    return actions.perform(ACTION_PAUSE, () => setBotRoutinePaused(token, botId, routine.id, !routine.paused))
  }

  async function remove() {
    const isDone = await actions.perform(ACTION_DELETE, () => deleteBotRoutine(token, botId, routine.id), {
      reload: false,
    })
    if (!isDone) return

    discard()
    await onDeleted(routine.id)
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
    togglePaused,
    remove,
    pending: actions.pending,
    error: actions.error,
    clearError: actions.clearError,
    isSavedNoticeVisible: savedNotice.isVisible,
  }
}
