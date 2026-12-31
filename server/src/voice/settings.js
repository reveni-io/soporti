import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { decodeStoredSecret, encodeStoredSecret } from '../auth/secret-cipher.js'
import { DEFAULT_VOICE, VOICE_OPTIONS } from '../constants.js'

const VOICE_KEY = 'voice_tts_voice'
const VOICE_ENABLED_KEY = 'voice_enabled'
const SPEECH_PROVIDER_KEY = 'voice_speech_provider'
const CARTESIA_API_KEY_KEY = 'voice_cartesia_api_key'
const CARTESIA_API_KEY_LABEL = 'Cartesia API key'
const CARTESIA_VOICE_KEY = 'voice_cartesia_voice'
const MAX_API_KEY_CHARS = 200
const CACHE_TTL_MS = 60_000

const cache = new Map()

async function readValue(key) {
  const stored = await getConfigValue(key)

  return key === CARTESIA_API_KEY_KEY ? decodeStoredSecret(stored, CARTESIA_API_KEY_LABEL) : stored
}

async function getCachedValue(key) {
  const entry = cache.get(key)
  if (entry && entry.expiresAt > Date.now()) return entry.value

  const value = await readValue(key)
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })
  return value
}

async function setCachedValue(key, value) {
  await setConfigValue(key, value)
  cache.delete(key)
}

function isStoredVoice(value) {
  return typeof value?.id === 'string' && typeof value.name === 'string'
}

export function parseVoice(value) {
  if (!VOICE_OPTIONS.includes(value)) return { error: 'That is not a supported voice.' }

  return { value }
}

export function parseCartesiaApiKey(value) {
  if (typeof value !== 'string') return { error: '"key" must be a string.' }

  const apiKey = value.trim()

  if (apiKey.length > MAX_API_KEY_CHARS) return { error: `The key is too long (max ${MAX_API_KEY_CHARS} characters).` }

  return { value: apiKey }
}

export function parseVoiceEnabled(value) {
  if (typeof value !== 'boolean') return { error: '"enabled" must be a boolean.' }

  return { value }
}

export async function getVoice() {
  const stored = await getCachedValue(VOICE_KEY)

  return VOICE_OPTIONS.includes(stored) ? stored : DEFAULT_VOICE
}

export async function setVoice(voice) {
  await setCachedValue(VOICE_KEY, voice)
}

export async function isVoiceEnabled() {
  return (await getCachedValue(VOICE_ENABLED_KEY)) === true
}

export async function setVoiceEnabled(enabled) {
  await setCachedValue(VOICE_ENABLED_KEY, enabled)
}

export async function getSpeechProviderId() {
  return getCachedValue(SPEECH_PROVIDER_KEY)
}

export async function setSpeechProviderId(providerId) {
  await setCachedValue(SPEECH_PROVIDER_KEY, providerId)
}

export async function getCartesiaApiKey() {
  const apiKey = await getCachedValue(CARTESIA_API_KEY_KEY)

  return typeof apiKey === 'string' && apiKey.length > 0 ? apiKey : null
}

export async function setCartesiaApiKey(apiKey) {
  await setConfigValue(CARTESIA_API_KEY_KEY, encodeStoredSecret(apiKey))
  cache.delete(CARTESIA_API_KEY_KEY)
}

export async function isCartesiaConfigured() {
  return Boolean(await getCartesiaApiKey())
}

export async function getCartesiaVoice() {
  const voice = await getCachedValue(CARTESIA_VOICE_KEY)

  return isStoredVoice(voice) ? voice : null
}

export async function setCartesiaVoice(voice) {
  await setCachedValue(CARTESIA_VOICE_KEY, voice)
}

export function _resetVoiceSettingsCacheForTests() {
  cache.clear()
}
