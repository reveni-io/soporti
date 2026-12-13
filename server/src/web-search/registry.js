import * as firecrawl from './firecrawl.js'
import * as tavily from './tavily.js'

export const DEFAULT_PROVIDER = tavily.id

const PROVIDERS = new Map([
  [tavily.id, tavily],
  [firecrawl.id, firecrawl],
])

export function listProviders() {
  return [...PROVIDERS.values()].map(provider => ({ id: provider.id, label: provider.label }))
}

export function isKnownProvider(providerId) {
  return PROVIDERS.has(providerId)
}

export function getProvider(providerId) {
  return PROVIDERS.get(providerId) ?? PROVIDERS.get(DEFAULT_PROVIDER)
}
