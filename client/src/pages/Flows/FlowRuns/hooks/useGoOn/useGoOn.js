import { useState } from 'react'
import { FLOW_RUN_FAILED } from '../../../../../constants.js'
import { goOnFlowRun, isConflict, isUnauthorized } from '../../../../../services/services.js'

function findFailedBlock(run, blocks) {
  if (run.status !== FLOW_RUN_FAILED || run.continuedAt) return null

  const failed = (run.steps ?? []).filter(step => step.error)

  return failed.map(step => blocks.find(block => block.id === step.blockId)).find(Boolean) ?? null
}

export function useGoOn({ flowId, run, graph, token, onLogout, onStarted, onStale }) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const block = findFailedBlock(run, graph.blocks)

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

  return { block, isStarting, error, goOn }
}
