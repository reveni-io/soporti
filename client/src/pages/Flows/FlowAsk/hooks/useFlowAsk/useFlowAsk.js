import { useCallback } from 'react'
import { getFlowAsk } from '../../../../../services/services.js'
import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'

export function useFlowAsk(token, askId, onLogout) {
  const fetchAsk = useCallback(authToken => getFlowAsk(authToken, askId), [askId])
  const { config, error, patchConfig, reload } = useAuthedConfig(fetchAsk, token, onLogout)

  function setAsk(ask) {
    patchConfig({ ask })
  }

  return { ask: config?.ask ?? null, loading: !config && !error, error, setAsk, reload }
}
