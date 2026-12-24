import { listFlowAsks } from '../../services/services.js'
import { useAuthedConfig } from '../useAuthedConfig/useAuthedConfig.js'

export function useFlowAsks(token, onLogout) {
  const { config, error, reload } = useAuthedConfig(listFlowAsks, token, onLogout)

  return { asks: config?.asks ?? [], error, reload }
}
