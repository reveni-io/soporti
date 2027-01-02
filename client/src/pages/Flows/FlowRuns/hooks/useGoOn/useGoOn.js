import { useState } from 'react'
import { FLOW_RUN_FAILED } from '../../../../../constants.js'
import { goOnFlowRun, isConflict, isUnauthorized } from '../../../../../services/services.js'

function findStillThere(blockId, { blocks, ranBlocks }) {
  const block = blocks.find(candidate => candidate.id === blockId)
  const ran = ranBlocks.find(candidate => candidate.id === blockId)

  return block && ran && block.type === ran.type ? block : null
}

function findFailedBlock(run, blocks) {
  if (run.status !== FLOW_RUN_FAILED || run.continuedAt) return null

  const failed = (run.steps ?? []).filter(step => step.error)
  const ranBlocks = run.graph?.blocks ?? blocks

  return failed.map(step => findStillThere(step.blockId, { blocks, ranBlocks })).find(Boolean) ?? null
}

export function useGoOn({ flowId, run, graph, token, onLogout, onStarted, onStale }) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const block = findFailedBlock(run, graph.blocks)

  async function handleGoOn() {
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

  return { block, isStarting, error, handleGoOn }
}
