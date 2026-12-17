import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'

export const GITHUB_TOKEN_KEY = 'github_token'
export const GITHUB_WEBHOOK_SECRET_KEY = 'github_webhook_secret'
export const REPO_CATALOG_KEY = 'repo_catalog'
export const GITHUB_WRITES_KEY = 'github_writes_enabled'

const CACHE_TTL_MS = 60_000
const SECRET_KEYS = new Set([GITHUB_TOKEN_KEY, GITHUB_WEBHOOK_SECRET_KEY])
const cache = new Map()

async function getCachedValue(key) {
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value
  }
  const stored = await getConfigValue(key)
  const value = SECRET_KEYS.has(key) ? decodeStoredSecret(stored, key) : stored
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })
  return value
}

export async function getGithubToken() {
  const stored = await getCachedValue(GITHUB_TOKEN_KEY)
  return typeof stored === 'string' && stored.length > 0 ? stored : null
}

export async function setGithubToken(token) {
  await setConfigValue(GITHUB_TOKEN_KEY, encodeStoredSecret(token))
  cache.delete(GITHUB_TOKEN_KEY)
}

export async function getWebhookSecret() {
  const stored = await getCachedValue(GITHUB_WEBHOOK_SECRET_KEY)
  return typeof stored === 'string' && stored.length > 0 ? stored : null
}

export async function setWebhookSecret(secret) {
  await setConfigValue(GITHUB_WEBHOOK_SECRET_KEY, encodeStoredSecret(secret))
  cache.delete(GITHUB_WEBHOOK_SECRET_KEY)
}

export async function getRepoCatalog() {
  const stored = await getCachedValue(REPO_CATALOG_KEY)
  return typeof stored === 'string' ? stored : ''
}

export async function setRepoCatalog(catalog) {
  await setConfigValue(REPO_CATALOG_KEY, catalog)
  cache.delete(REPO_CATALOG_KEY)
}

export async function getGithubWritesEnabled() {
  return (await getCachedValue(GITHUB_WRITES_KEY)) === true
}

export async function setGithubWritesEnabled(enabled) {
  await setConfigValue(GITHUB_WRITES_KEY, enabled)
  cache.delete(GITHUB_WRITES_KEY)
}

export async function areGithubWritesEnabled() {
  const [token, enabled] = await Promise.all([getGithubToken(), getGithubWritesEnabled()])

  return token !== null && enabled
}

export function _resetSettingsCacheForTests() {
  cache.clear()
}
