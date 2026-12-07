import { useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { runSchedule, setSchedulePaused } from '../../../../services/services.js'
import { ACTION_PAUSE, ACTION_RUN } from '../useScheduleEditor/useScheduleEditor.js'

export function useScheduleActions({ token, schedule, onLogout, onChanged }) {
  const action = useSaveField(onLogout)
  const [pending, setPending] = useState(null)

  async function perform(name, request) {
    setPending(name)
    const isDone = await action.save(request)
    if (isDone) await onChanged()
    setPending(null)
  }

  function runNow() {
    return perform(ACTION_RUN, () => runSchedule(token, schedule.id))
  }

  function togglePaused() {
    return perform(ACTION_PAUSE, () => setSchedulePaused(token, schedule.id, !schedule.paused))
  }

  return { pending, error: action.error, isDirty: false, problem: null, runNow, togglePaused }
}
