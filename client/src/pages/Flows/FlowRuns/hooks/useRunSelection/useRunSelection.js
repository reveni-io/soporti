import { useState } from 'react'

export function useRunSelection({ runs, reload }) {
  const [pickedRunId, setPickedRunId] = useState(null)
  const [pickedStep, setPickedStep] = useState(0)
  const run = runs.find(other => other.id === pickedRunId) ?? runs[0] ?? null
  const steps = run?.steps ?? []
  const step = steps[Math.min(pickedStep, steps.length - 1)] ?? null

  function pickRun(id) {
    setPickedRunId(id)
    setPickedStep(0)
  }

  function pickBlock(blockId) {
    const index = steps.findLastIndex(other => other.blockId === blockId)

    if (index >= 0) setPickedStep(index)
  }

  async function takeStarted(started) {
    await reload()
    pickRun(started.id)
  }

  return { run, step, pickRun, pickStep: setPickedStep, pickBlock, takeStarted }
}
