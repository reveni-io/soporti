import { useState } from 'react'
import { FLOW_RUN_FAILED } from '../../../../../constants.js'
import { goOnFlowRun, isUnauthorized } from '../../../../../services/services.js'

function findFailedStep(run) {
  if (run.status !== FLOW_RUN_FAILED) return null

  return run.steps?.findLast(step => step.error) ?? null
}

export function useGoOn({ flow, run, token, onLogout, onStarted }) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const failed = findFailedStep(run)
  const block = failed ? (flow.graph.blocks.find(other => other.id === failed.blockId) ?? null) : null

  async function goOn() {
    setIsStarting(true)
    setError(null)

    try {
      const { run: started } = await goOnFlowRun(token, flow.id, run.id)

      onStarted(started)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
    } finally {
      setIsStarting(false)
    }
  }

  return { failed, block, isStarting, error, goOn }
}
