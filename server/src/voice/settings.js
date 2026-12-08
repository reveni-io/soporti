import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { getOpenAIApiKey } from '../llm/settings.js'
import { DEFAULT_VOICE, VOICE_OPTIONS } from '../constants.js'
import { isReadAloudSupported } from './realtime-speech.js'

const VOICE_KEY = 'voice_tts_voice'
const VOICE_ENABLED_KEY = 'voice_enabled'
const CACHE_TTL_MS = 60_000

const cache = new Map()

async function getCachedValue(key) {
  const entry = cache.get(key)
  if (entry && entry.expiresAt > Date.now()) return entry.value

  const value = await getConfigValue(key)
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS })
  return value
}

async function setCachedValue(key, value) {
  await setConfigValue(key, value)
  cache.delete(key)
}

export function parseVoice(value) {
  if (!VOICE_OPTIONS.includes(value)) return { error: 'That is not a supported voice.' }

  return { value }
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

export async function hasSpeechCredentials() {
  return Boolean(await getOpenAIApiKey())
}

export async function isVoiceAvailable() {
  const [enabled, hasCredentials] = await Promise.all([isVoiceEnabled(), hasSpeechCredentials()])

  return enabled && hasCredentials && isReadAloudSupported()
}

export function _resetVoiceSettingsCacheForTests() {
  cache.clear()
}
