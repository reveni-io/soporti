import { useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { runSchedule, setSchedulePaused } from '../../../../services/services.js'

export const ACTION_SAVE = 'save'
export const ACTION_RUN = 'run'
export const ACTION_PAUSE = 'pause'
export const ACTION_DELETE = 'delete'

export function useScheduleActions({ token, schedule, onLogout, onChanged }) {
  const action = useSaveField(onLogout)
  const [pending, setPending] = useState(null)

  async function perform(name, request, { reload = true } = {}) {
    setPending(name)
    const isDone = await action.save(request)
    if (isDone && reload) await onChanged()
    setPending(null)
    return isDone
  }

  function runNow() {
    return perform(ACTION_RUN, () => runSchedule(token, schedule.id))
  }

  function togglePaused() {
    return perform(ACTION_PAUSE, () => setSchedulePaused(token, schedule.id, !schedule.paused))
  }

  return { pending, error: action.error, clearError: action.clearError, perform, runNow, togglePaused }
}
