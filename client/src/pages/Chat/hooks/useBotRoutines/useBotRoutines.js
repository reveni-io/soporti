import { deleteBotRoutine, getBotRoutines, setBotRoutinePaused } from '../../../../services/services.js'
import { useBotCollection } from '../useBotCollection/useBotCollection.js'

const NO_ROUTINES = []

export function useBotRoutines(token, botId, onLogout) {
  const { data, loading, error, isBusy, actionError, perform } = useBotCollection(getBotRoutines, {
    token,
    botId,
    onLogout,
  })

  function togglePaused(routine) {
    return perform(() => setBotRoutinePaused(token, botId, routine.id, !routine.paused))
  }

  function remove(routineId) {
    return perform(() => deleteBotRoutine(token, botId, routineId))
  }

  return { routines: data?.routines ?? NO_ROUTINES, loading, error, isBusy, actionError, togglePaused, remove }
}
