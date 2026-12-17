import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'

export const WEB_SEARCH_PROVIDER_KEY = 'web_search_provider'

const API_KEY_SUFFIX = '_api_key'
const CACHE_TTL_MS = 60_000

const cache = new Map()

export function apiKeyConfigKey(providerId) {
  return `${providerId}${API_KEY_SUFFIX}`
}

async function getCachedValue(key) {
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) return hit.value

  const stored = await getConfigValue(key)
  const plain = key.endsWith(API_KEY_SUFFIX) ? decodeStoredSecret(stored, key) : stored
  const value = typeof plain === 'string' && plain.length > 0 ? plain : null
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })

  return value
}

async function setValue(key, value) {
  await setConfigValue(key, value)
  cache.delete(key)
}

export async function getWebSearchProvider() {
  return getCachedValue(WEB_SEARCH_PROVIDER_KEY)
}

export async function setWebSearchProvider(providerId) {
  await setValue(WEB_SEARCH_PROVIDER_KEY, providerId)
}

export async function getWebSearchApiKey(providerId) {
  return getCachedValue(apiKeyConfigKey(providerId))
}

export async function setWebSearchApiKey(providerId, apiKey) {
  await setValue(apiKeyConfigKey(providerId), encodeStoredSecret(apiKey))
}

export function _resetWebSearchSettingsCacheForTests() {
  cache.clear()
}
