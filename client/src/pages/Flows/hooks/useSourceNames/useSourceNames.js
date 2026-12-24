import { useAuthedConfig } from '../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getIntegrations } from '../../../../services/services.js'
import { INTEGRATION_PREFIX } from '../../block-catalog.js'

export function useSourceNames(token, onLogout) {
  const { config } = useAuthedConfig(getIntegrations, token, onLogout)
  const names = new Map((config?.integrations ?? []).map(item => [`${INTEGRATION_PREFIX}${item.id}`, item.name]))

  return { nameOf: source => names.get(source) ?? source.replace(INTEGRATION_PREFIX, '') }
}
