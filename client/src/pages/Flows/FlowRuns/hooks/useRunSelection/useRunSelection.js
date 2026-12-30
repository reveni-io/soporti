import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FLOW_RUN_PARAM } from '../../../../../constants.js'

const NO_STEP = { runId: null, index: 0 }

export function useRunSelection({ runs, reload }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const [pickedStep, setPickedStep] = useState(NO_STEP)
  const pickedRunId = Number(searchParams.get(FLOW_RUN_PARAM)) || null
  const picked = runs.find(other => other.id === pickedRunId) ?? null
  const run = picked ?? runs[0] ?? null
  const isPickedMissing = pickedRunId !== null && runs.length > 0 && !picked
  const steps = run?.steps ?? []
  const index = pickedStep.runId === run?.id ? pickedStep.index : 0
  const step = steps[Math.min(index, steps.length - 1)] ?? null

  function pickRun(id) {
    setSearchParams({ [FLOW_RUN_PARAM]: String(id) }, { replace: true })
  }

  function pickStep(stepIndex) {
    if (pickedRunId !== run.id) pickRun(run.id)

    setPickedStep({ runId: run.id, index: stepIndex })
  }

  function pickBlock(blockId) {
    const stepIndex = steps.findLastIndex(other => other.blockId === blockId)

    if (stepIndex >= 0) pickStep(stepIndex)
  }

  async function takeStarted(started) {
    await reload()
    pickRun(started.id)
  }

  return { run, isPickedMissing, step, pickRun, pickStep, pickBlock, takeStarted }
}
