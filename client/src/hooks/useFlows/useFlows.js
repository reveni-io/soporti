import { listFlows } from '../../services/services.js'
import { useAuthedConfig } from '../useAuthedConfig/useAuthedConfig.js'

const NO_FLOWS = []

export function useFlows(token, onLogout) {
  const { config, error } = useAuthedConfig(listFlows, token, onLogout)

  return { flows: config?.flows ?? NO_FLOWS, loading: !config && !error, error }
}
