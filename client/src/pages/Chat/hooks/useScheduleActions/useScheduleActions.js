import { runSchedule, setSchedulePaused } from '../../../../services/services.js'
import { usePendingActions } from '../usePendingActions/usePendingActions.js'

export const ACTION_SAVE = 'save'
export const ACTION_RUN = 'run'
export const ACTION_PAUSE = 'pause'
export const ACTION_DELETE = 'delete'

export function useScheduleActions({ token, schedule, onLogout, onChanged }) {
  const { pending, error, clearError, perform } = usePendingActions({ onLogout, onChanged })

  function runNow() {
    return perform(ACTION_RUN, () => runSchedule(token, schedule.id))
  }

  function togglePaused() {
    return perform(ACTION_PAUSE, () => setSchedulePaused(token, schedule.id, !schedule.paused))
  }

  return { pending, error, clearError, perform, runNow, togglePaused }
}
