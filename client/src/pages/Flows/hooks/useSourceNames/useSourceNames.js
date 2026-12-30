import { FLOW_INTEGRATION_PREFIX } from '../../../../constants.js'
import { useAuthedConfig } from '../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getIntegrations } from '../../../../services/services.js'

const EVERY_SOURCE = 'Every source'

export function useSourceNames(token, onLogout) {
  const { config, error } = useAuthedConfig(getIntegrations, token, onLogout)
  const loaded = config?.integrations ?? null
  const integrations = loaded ?? []
  const names = new Map(integrations.map(item => [`${FLOW_INTEGRATION_PREFIX}${item.id}`, item.name]))
  const selectable = integrations.filter(item => item.selectable).map(item => item.name)

  function nameOf(source) {
    return names.get(source) ?? source.replace(FLOW_INTEGRATION_PREFIX, '')
  }

  function describeSources(sources) {
    if (sources.length > 0) return sources.map(nameOf).join(', ')

    return selectable.length > 0 ? selectable.join(', ') : EVERY_SOURCE
  }

  return { integrations: loaded, error, describeSources }
}
