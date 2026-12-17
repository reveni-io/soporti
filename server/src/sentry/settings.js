import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'
import { DEFAULT_SENTRY_ISSUE_LIMIT, MAX_SENTRY_ISSUE_LIMIT } from '../constants.js'

export const SENTRY_AUTH_TOKEN_KEY = 'sentry_auth_token'
export const SENTRY_ORG_KEY = 'sentry_org'
export const SENTRY_ISSUE_LIMIT_KEY = 'sentry_issue_limit'

const CACHE_TTL_MS = 60_000
const cache = new Map()

function toNonEmptyString(stored) {
  return typeof stored === 'string' && stored.length > 0 ? stored : null
}

function toPositiveInteger(stored) {
  const n = Number(stored)
  return Number.isInteger(n) && n > 0 ? n : null
}

async function getCachedValue(key, normalize = toNonEmptyString) {
  const entry = cache.get(key)
  if (entry && entry.expiresAt > Date.now()) {
    return entry.value
  }
  const stored = await getConfigValue(key)
  const plain = key === SENTRY_AUTH_TOKEN_KEY ? decodeStoredSecret(stored, key) : stored
  const value = normalize(plain)
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })
  return value
}

export async function getSentryToken() {
  return getCachedValue(SENTRY_AUTH_TOKEN_KEY)
}

export async function setSentryToken(token) {
  await setConfigValue(SENTRY_AUTH_TOKEN_KEY, encodeStoredSecret(token))
  cache.delete(SENTRY_AUTH_TOKEN_KEY)
}

export async function getSentryOrg() {
  return getCachedValue(SENTRY_ORG_KEY)
}

export async function setSentryOrg(org) {
  await setConfigValue(SENTRY_ORG_KEY, org)
  cache.delete(SENTRY_ORG_KEY)
}

export async function getSentryIssueLimit() {
  const limit = await getCachedValue(SENTRY_ISSUE_LIMIT_KEY, toPositiveInteger)

  if (limit === null) return DEFAULT_SENTRY_ISSUE_LIMIT

  return Math.min(limit, MAX_SENTRY_ISSUE_LIMIT)
}

export async function setSentryIssueLimit(limit) {
  await setConfigValue(SENTRY_ISSUE_LIMIT_KEY, limit ?? '')
  cache.delete(SENTRY_ISSUE_LIMIT_KEY)
}

export async function isSentryConfigured() {
  const [token, org] = await Promise.all([getSentryToken(), getSentryOrg()])
  return Boolean(token && org)
}

export function _resetSentrySettingsCacheForTests() {
  cache.clear()
}
