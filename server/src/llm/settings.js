import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'

export const LLM_PROVIDER_KEY = 'llm_provider'
export const OPENAI_API_KEY_KEY = 'openai_api_key'
export const OPENAI_MODEL_KEY = 'openai_model'
export const ANTHROPIC_API_KEY_KEY = 'anthropic_api_key'
export const ANTHROPIC_MODEL_KEY = 'anthropic_model'
export const OPENROUTER_API_KEY_KEY = 'openrouter_api_key'
export const OPENROUTER_MODEL_KEY = 'openrouter_model'
export const REASONING_EFFORT_KEY = 'reasoning_effort'

const MODEL_KEYS = {
  openai: OPENAI_MODEL_KEY,
  anthropic: ANTHROPIC_MODEL_KEY,
  openrouter: OPENROUTER_MODEL_KEY,
}
const CHANNEL_PROVIDER_FIELD = 'provider'
const CHANNEL_MODEL_FIELD = 'model'
const SECRET_KEYS = new Set([OPENAI_API_KEY_KEY, ANTHROPIC_API_KEY_KEY, OPENROUTER_API_KEY_KEY])

const CACHE_TTL_MS = 60_000
const cache = new Map()

async function getCachedValue(key) {
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value
  }

  const stored = await getConfigValue(key)
  const plain = SECRET_KEYS.has(key) ? decodeStoredSecret(stored, key) : stored
  const value = typeof plain === 'string' && plain.trim().length > 0 ? plain.trim() : null
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })
  return value
}

async function setValue(key, value) {
  await setConfigValue(key, value)
  cache.delete(key)
}

async function setSecretValue(key, value) {
  await setValue(key, encodeStoredSecret(value))
}

export async function getLlmProvider() {
  return getCachedValue(LLM_PROVIDER_KEY)
}

export async function setLlmProvider(provider) {
  await setValue(LLM_PROVIDER_KEY, provider)
}

export async function getOpenAIApiKey() {
  return getCachedValue(OPENAI_API_KEY_KEY)
}

export async function setOpenAIApiKey(apiKey) {
  await setSecretValue(OPENAI_API_KEY_KEY, apiKey)
}

export async function getOpenAIModel() {
  return getCachedValue(OPENAI_MODEL_KEY)
}

export async function setOpenAIModel(model) {
  await setValue(OPENAI_MODEL_KEY, model)
}

export async function getAnthropicApiKey() {
  return getCachedValue(ANTHROPIC_API_KEY_KEY)
}

export async function setAnthropicApiKey(apiKey) {
  await setSecretValue(ANTHROPIC_API_KEY_KEY, apiKey)
}

export async function getAnthropicModel() {
  return getCachedValue(ANTHROPIC_MODEL_KEY)
}

export async function setAnthropicModel(model) {
  await setValue(ANTHROPIC_MODEL_KEY, model)
}

export async function getProviderModel(providerId) {
  return getCachedValue(MODEL_KEYS[providerId])
}

export async function getOpenRouterApiKey() {
  return getCachedValue(OPENROUTER_API_KEY_KEY)
}

export async function setOpenRouterApiKey(apiKey) {
  await setSecretValue(OPENROUTER_API_KEY_KEY, apiKey)
}

export async function getOpenRouterModel() {
  return getCachedValue(OPENROUTER_MODEL_KEY)
}

export async function setOpenRouterModel(model) {
  await setValue(OPENROUTER_MODEL_KEY, model)
}

function channelKey(channel, field) {
  return `llm_channel_${channel}_${field}`
}

export async function getChannelSelection(channel) {
  const [provider, model] = await Promise.all([
    getCachedValue(channelKey(channel, CHANNEL_PROVIDER_FIELD)),
    getCachedValue(channelKey(channel, CHANNEL_MODEL_FIELD)),
  ])

  return { provider, model }
}

export async function setChannelProvider(channel, provider) {
  await setValue(channelKey(channel, CHANNEL_PROVIDER_FIELD), provider)
}

export async function setChannelModel(channel, model) {
  await setValue(channelKey(channel, CHANNEL_MODEL_FIELD), model)
}

export async function getReasoningEffort() {
  return getCachedValue(REASONING_EFFORT_KEY)
}

export async function setReasoningEffort(effort) {
  await setValue(REASONING_EFFORT_KEY, effort)
}

export function _resetLlmSettingsCacheForTests() {
  cache.clear()
}
