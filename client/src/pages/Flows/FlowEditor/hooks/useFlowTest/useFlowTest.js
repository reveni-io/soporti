import { useCallback, useState } from 'react'
import { FLOW_RUN_RUNNING, FLOW_TEST_POLL_MS } from '../../../../../constants.js'
import { getFlowTest, isUnauthorized, stopFlowTest, testFlow } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { describeTestStep, isTestLive, lastStepOf, markTest } from '../../flow-test.js'

export function useFlowTest({ token, flowId, flush, onLogout }) {
  const [runId, setRunId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [isBusy, setIsBusy] = useState(false)
  const fetchTest = useCallback(
    async authToken => {
      if (!runId) return null

      return getFlowTest(authToken, flowId, runId)
    },
    [flowId, runId]
  )
  const { data, replaceData, error, reload } = usePolledResource(fetchTest, {
    token,
    intervalMs: FLOW_TEST_POLL_MS,
    shouldPoll: isTestLive,
    onLogout,
  })

  async function act(action) {
    setIsBusy(true)
    setActionError(null)

    try {
      await action()
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setActionError(err.message)
    } finally {
      setIsBusy(false)
    }
  }

  function handleStart(sample) {
    return act(async () => {
      await flush()
      const { run } = await testFlow(token, flowId, sample)

      replaceData({ run, ask: null })
      setRunId(run.id)
    })
  }

  function handleStop() {
    return act(async () => {
      await stopFlowTest(token, flowId)
      await reload()
    })
  }

  function handleAnswered() {
    replaceData(current => ({ run: { ...current.run, status: FLOW_RUN_RUNNING }, ask: null }))
  }

  function forBlock(block) {
    const lastStep = block ? lastStepOf(data, block.id) : null

    return {
      ask: data?.ask ?? null,
      note: lastStep ? describeTestStep(lastStep, block) : null,
      onAnswered: handleAnswered,
    }
  }

  return {
    test: data,
    marks: markTest(data),
    error: actionError ?? error,
    isBusy,
    handleStart,
    handleStop,
    handleAnswered,
    forBlock,
  }
}
