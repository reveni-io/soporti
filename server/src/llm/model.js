import { getProvider, isKnownProvider } from './registry.js'
import { getChannelSelection, getLlmProvider, getReasoningEffort } from './settings.js'
import { DEFAULT_REASONING_EFFORT, EXTENDED_REASONING_EFFORT_LEVELS, REASONING_EFFORT_LEVELS } from '../constants.js'

const NO_CHANNEL_SELECTION = { provider: null, model: null }

async function resolveSelection(channel) {
  const stored = channel ? await getChannelSelection(channel) : NO_CHANNEL_SELECTION
  const providerId = isKnownProvider(stored.provider) ? stored.provider : await getLlmProvider()

  return { provider: getProvider(providerId), modelId: stored.model }
}

async function resolveEffort(override) {
  if (EXTENDED_REASONING_EFFORT_LEVELS.includes(override)) return override

  const stored = await getReasoningEffort()
  return REASONING_EFFORT_LEVELS.includes(stored) ? stored : DEFAULT_REASONING_EFFORT
}

export async function describeProvider() {
  const { provider } = await resolveSelection(null)
  return { label: provider.label, configured: await provider.isConfigured() }
}

export async function isConfigured() {
  const { provider } = await resolveSelection(null)
  return provider.isConfigured()
}

export async function isChannelConfigured(channel) {
  const { provider, modelId } = await resolveSelection(channel)
  return provider.isConfigured({ modelId })
}

export async function resolveModelForAgent({
  channel = null,
  provider: providerId = null,
  model: modelId = null,
  effort = null,
} = {}) {
  const selection = providerId ? { provider: getProvider(providerId), modelId: null } : await resolveSelection(channel)
  const { provider } = selection
  const [{ modelId: resolved, model }, resolvedEffort] = await Promise.all([
    provider.buildModel({ modelId: modelId ?? selection.modelId }),
    resolveEffort(effort),
  ])
  const modelSettings = provider.modelSettings(resolved, { effort: resolvedEffort })

  return {
    modelId: resolved,
    model,
    modelSettings,
    finalAnswerModelSettings: { ...modelSettings, ...provider.finalAnswerSettings() },
  }
}

export async function cacheBreakpoint({ channel = null } = {}) {
  const { provider } = await resolveSelection(channel)
  return provider.cacheBreakpoint()
}

export async function withToolSearch(tools, { channel = null, deferredNames }) {
  if (!tools.some(tool => deferredNames.has(tool.name))) return tools

  const { provider, modelId } = await resolveSelection(channel)
  return provider.withToolSearch(tools, { modelId, deferredNames })
}

export async function isProviderConfigured(providerId, { model = null } = {}) {
  return getProvider(providerId).isConfigured({ modelId: model })
}

export async function wrapSession(underlyingSession, { channel = null } = {}) {
  const { provider } = await resolveSelection(channel)
  return provider.wrapSession(underlyingSession)
}

export async function replaysReasoning({ channel = null } = {}) {
  const { provider } = await resolveSelection(channel)
  return provider.replaysReasoning
}

export async function usesContinuationToken({ channel = null } = {}) {
  const { provider } = await resolveSelection(channel)
  return provider.continuationToken
}
