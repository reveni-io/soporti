import { useCallback, useState } from 'react'
import { FLOW_LIVE_RUN_STATUSES, FLOW_RUN_RUNNING } from '../../../../../constants.js'
import { getFlowTest, isUnauthorized, stopFlowTest, testFlow } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { describeTestStep, lastStepOf, markTest } from '../../flow-test.js'

const POLL_MS = 1500

export function isTestLive(test) {
  return Boolean(test?.run) && FLOW_LIVE_RUN_STATUSES.has(test.run.status)
}

export function useFlowTest({ token, flowId, onLogout }) {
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
  const { data, setData, error, reload } = usePolledResource(fetchTest, {
    token,
    intervalMs: POLL_MS,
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

  function start(sample) {
    return act(async () => {
      const { run } = await testFlow(token, flowId, sample)

      setData({ run, ask: null })
      setRunId(run.id)
    })
  }

  function stop() {
    return act(async () => {
      await stopFlowTest(token, flowId)
      await reload()
    })
  }

  function markAnswered() {
    setData(current => ({ run: { ...current.run, status: FLOW_RUN_RUNNING }, ask: null }))
  }

  function forBlock(block) {
    const lastStep = block ? lastStepOf(data, block.id) : null

    return {
      ask: data?.ask ?? null,
      note: lastStep ? describeTestStep(lastStep, block) : null,
      onAnswered: markAnswered,
      onStop: stop,
    }
  }

  return {
    test: data,
    marks: markTest(data),
    error: actionError ?? error,
    isBusy,
    start,
    stop,
    markAnswered,
    forBlock,
  }
}
