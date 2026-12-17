import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'

export const JEV_API_KEY_KEY = 'jev_api_key'

const CACHE_TTL_MS = 60_000
const cache = new Map()

async function getCachedValue(key) {
  const entry = cache.get(key)
  if (entry && entry.expiresAt > Date.now()) return entry.value

  const stored = await getConfigValue(key)
  const value = decodeStoredSecret(stored, key)
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })

  return value
}

async function saveValue(key, value) {
  await setConfigValue(key, encodeStoredSecret(value))
  cache.delete(key)
}

export async function getJevApiKey() {
  const stored = await getCachedValue(JEV_API_KEY_KEY)

  return typeof stored === 'string' && stored.length > 0 ? stored : null
}

export async function isConfigured() {
  return (await getJevApiKey()) !== null
}

export async function setJevApiKey(apiKey) {
  await saveValue(JEV_API_KEY_KEY, apiKey)
}

export function _resetJevSettingsCacheForTests() {
  cache.clear()
}
