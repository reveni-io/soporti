import { listFlowAsks } from '../../../../../services/services.js'
import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'

export function useFlowAsks(token, onLogout) {
  const { config, error } = useAuthedConfig(listFlowAsks, token, onLogout)

  return { asks: config?.asks ?? [], error }
}
