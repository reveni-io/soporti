import { useState } from 'react'
import { FLOW_RUN_FAILED } from '../../../../../constants.js'
import { goOnFlowRun, isConflict, isUnauthorized } from '../../../../../services/services.js'

function findFailedStep(run) {
  if (run.status !== FLOW_RUN_FAILED || run.continuedAt) return null

  return run.steps?.findLast(step => step.error) ?? null
}

export function useGoOn({ flowId, run, graph, token, onLogout, onStarted, onStale }) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const failed = findFailedStep(run)
  const { blocks } = graph
  const block = failed ? (blocks.find(other => other.id === failed.blockId) ?? null) : null

  async function goOn() {
    setIsStarting(true)
    setError(null)

    try {
      const { run: started } = await goOnFlowRun(token, flowId, run.id)

      onStarted(started)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
      if (isConflict(err)) onStale()
    } finally {
      setIsStarting(false)
    }
  }

  return { failed, block, isStarting, error, goOn }
}
