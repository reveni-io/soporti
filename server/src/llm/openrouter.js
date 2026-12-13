import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { aisdk } from '@openai/agents-extensions/ai-sdk'
import { getOpenRouterApiKey, getOpenRouterModel } from './settings.js'

export const id = 'openrouter'
export const label = 'OpenRouter'
export const continuationToken = false
export const replaysReasoning = false

const BASE_URL = 'https://openrouter.ai/api/v1'
const MAX_RETRIES = 2
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529])
const EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'xhigh'])
const EFFORT_FALLBACKS = new Map([['max', 'xhigh']])

let providerInstance = null
let providerInstanceKey = null

async function getProvider() {
  const apiKey = await getOpenRouterApiKey()
  if (!apiKey) return null

  if (!providerInstance || providerInstanceKey !== apiKey) {
    providerInstance = createOpenAICompatible({
      name: id,
      baseURL: BASE_URL,
      apiKey,
      supportsStructuredOutputs: true,
    })
    providerInstanceKey = apiKey
  }

  return providerInstance
}

export async function isConfigured({ modelId = null } = {}) {
  const [apiKey, model] = await Promise.all([getOpenRouterApiKey(), modelId ?? getOpenRouterModel()])
  return Boolean(apiKey && model)
}

export async function buildModel({ modelId: override = null } = {}) {
  const provider = await getProvider()
  if (!provider) {
    throw new Error('OpenRouter API key not configured. Set it in the admin panel (LLM section).')
  }

  const modelId = override ?? (await getOpenRouterModel())
  if (!modelId) {
    throw new Error('OpenRouter model not configured. Set it in the admin panel (LLM section).')
  }

  return { modelId, model: aisdk(provider(modelId)) }
}

export function retryPolicy({ normalized }) {
  if (normalized.isAbort) return false
  if (normalized.isNetworkError) return true

  return normalized.statusCode !== undefined && RETRYABLE_STATUS.has(normalized.statusCode)
}

export function modelSettings(_modelId, { effort } = {}) {
  const reasoningEffort = EFFORT_FALLBACKS.get(effort) ?? effort
  const retry = { maxRetries: MAX_RETRIES, policy: retryPolicy }
  if (!EFFORT_LEVELS.has(reasoningEffort)) return { retry }

  return {
    retry,
    providerData: { providerOptions: { [id]: { reasoningEffort } } },
  }
}

export function finalAnswerSettings() {
  return { toolChoice: 'none' }
}

export function cacheBreakpoint() {
  return {}
}

export function withToolSearch(tools) {
  return tools
}

export function wrapSession(underlyingSession) {
  return underlyingSession
}

export function _resetOpenRouterProviderForTests() {
  providerInstance = null
  providerInstanceKey = null
}
