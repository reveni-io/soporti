import { useCallback } from 'react'
import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'

const NO_POLL_INTERVAL_MS = 0

function neverPoll() {
  return false
}

export function useBotCollection(fetchCollection, { token, botId, onLogout }) {
  const fetchForBot = useCallback(currentToken => fetchCollection(currentToken, botId), [fetchCollection, botId])
  const { data, loading, error, reload } = usePolledResource(fetchForBot, {
    token,
    intervalMs: NO_POLL_INTERVAL_MS,
    shouldPoll: neverPoll,
    onLogout,
  })
  const action = useSaveField(onLogout)

  async function perform(request) {
    const isDone = await action.save(request)
    if (isDone) await reload()
  }

  return { data, loading, error, reload, isBusy: action.saving, actionError: action.error, perform }
}
