import { getConfigValue, setConfigValue } from '../db/app-config.js'

const WRAPPED_EDITION_KEY = 'wrapped_edition'
const WRAPPED_VISIBLE_UNTIL_KEY = 'wrapped_visible_until'

const CACHE_TTL_MS = 60_000
const DAY_FORMAT_LOCALE = 'en-CA'
const cache = new Map()

function toEdition(stored) {
  return stored !== null && typeof stored === 'object' ? stored : null
}

function toDay(stored) {
  return typeof stored === 'string' && stored.length > 0 ? stored : null
}

async function getCachedValue(key, normalize) {
  const entry = cache.get(key)
  if (entry && entry.expiresAt > Date.now()) return entry.value

  const value = normalize(await getConfigValue(key))
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })

  return value
}

function todayIn(timeZone, now) {
  const format = new Intl.DateTimeFormat(DAY_FORMAT_LOCALE, {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  return format.format(now)
}

export async function getWrappedEdition() {
  return getCachedValue(WRAPPED_EDITION_KEY, toEdition)
}

export async function setWrappedEdition(edition) {
  await setConfigValue(WRAPPED_EDITION_KEY, edition ?? '')
  cache.delete(WRAPPED_EDITION_KEY)
}

export async function getWrappedVisibleUntil() {
  return getCachedValue(WRAPPED_VISIBLE_UNTIL_KEY, toDay)
}

export async function setWrappedVisibleUntil(day) {
  await setConfigValue(WRAPPED_VISIBLE_UNTIL_KEY, day ?? '')
  cache.delete(WRAPPED_VISIBLE_UNTIL_KEY)
}

export async function getAvailableWrappedEdition(now = new Date()) {
  const [edition, visibleUntil] = await Promise.all([getWrappedEdition(), getWrappedVisibleUntil()])

  if (!edition) return null
  if (visibleUntil && todayIn(edition.timeZone, now) > visibleUntil) return null

  return edition
}

export function _resetWrappedSettingsCacheForTests() {
  cache.clear()
}
