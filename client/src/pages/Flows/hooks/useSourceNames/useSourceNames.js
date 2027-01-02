import { FLOW_INTEGRATION_PREFIX } from '../../../../constants.js'
import { useAuthedConfig } from '../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getIntegrations } from '../../../../services/services.js'

const EVERY_SOURCE = 'Every source'
const GITHUB_INTEGRATION_ID = 'github'

export function useSourceNames(token, onLogout) {
  const { config, error } = useAuthedConfig(getIntegrations, token, onLogout)
  const loaded = config?.integrations ?? null
  const integrations = loaded ?? []
  const names = new Map(integrations.map(item => [`${FLOW_INTEGRATION_PREFIX}${item.id}`, item.name]))
  const everyName = integrations.map(item => item.name)

  function nameOf(source) {
    return names.get(source) ?? source.replace(FLOW_INTEGRATION_PREFIX, '')
  }

  function isKeptAnyway(integration, picksRepos) {
    if (integration.selectable) return false

    return integration.id !== GITHUB_INTEGRATION_ID || !picksRepos
  }

  function describeSources(sources) {
    if (sources.length === 0) return everyName.length > 0 ? everyName.join(', ') : EVERY_SOURCE

    const picksRepos = sources.some(source => !source.startsWith(FLOW_INTEGRATION_PREFIX))
    const kept = integrations.filter(integration => isKeptAnyway(integration, picksRepos))

    return [...new Set([...sources.map(nameOf), ...kept.map(integration => integration.name)])].join(', ')
  }

  return { integrations: loaded, error, describeSources }
}
