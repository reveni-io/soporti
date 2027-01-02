import { useState } from 'react'
import { FLOW_RUN_RUNNING, FLOW_RUN_WAITING } from '../../../../../constants.js'
import { isConflict, isUnauthorized, stopFlowRun } from '../../../../../services/services.js'

const STOPPABLE = new Set([FLOW_RUN_RUNNING, FLOW_RUN_WAITING])

export function useStopRun({ flowId, run, token, onLogout, onStopped }) {
  const [isStopping, setIsStopping] = useState(false)
  const [error, setError] = useState(null)

  async function handleStop() {
    setIsStopping(true)
    setError(null)

    try {
      await stopFlowRun(token, flowId, run.id)
      await onStopped()
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }

      if (isConflict(err)) {
        await onStopped()
        return
      }

      setError(err.message)
    } finally {
      setIsStopping(false)
    }
  }

  return { canStop: STOPPABLE.has(run.status) && !run.isTest, isStopping, error, handleStop }
}
