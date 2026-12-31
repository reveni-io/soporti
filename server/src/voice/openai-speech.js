import { getOpenAIApiKey } from '../llm/settings.js'
import { isReadAloudSupported, readAloud, SPEECH_MODEL, warmUpSpeech } from './realtime-speech.js'
import { getVoice } from './settings.js'
import { SpeechProviderError } from './speech-error.js'
import { speechUsage } from './usage.js'
import { VOICE_OPTIONS } from '../constants.js'

export const id = 'openai'
export const label = 'OpenAI'
export const model = SPEECH_MODEL

const NOT_CONFIGURED_MESSAGE = 'Reading answers aloud with OpenAI needs its API key: configure it in /admin → LLM.'

export async function speechReadiness() {
  return { configured: Boolean(await getOpenAIApiKey()), supported: isReadAloudSupported() }
}

function toVoice(voiceId) {
  return { id: voiceId, name: voiceId.charAt(0).toUpperCase() + voiceId.slice(1), description: '', language: null }
}

export async function speak({ text, voice: chosen, signal, onAudio }) {
  const [apiKey, stored] = await Promise.all([getOpenAIApiKey(), getVoice()])

  if (!apiKey) throw new SpeechProviderError(NOT_CONFIGURED_MESSAGE)

  const usage = await readAloud({ apiKey, text, voice: chosen?.id ?? stored, signal, onAudio })

  return speechUsage(usage)
}

export async function activeVoiceId() {
  return getVoice()
}

export async function prepare() {
  const [apiKey, voice] = await Promise.all([getOpenAIApiKey(), getVoice()])
  if (!apiKey) return

  warmUpSpeech({ apiKey, voice })
}

export async function listVoices({ query }) {
  const search = query.toLowerCase()

  return { voices: VOICE_OPTIONS.filter(voiceId => voiceId.includes(search)).map(toVoice), nextCursor: null }
}

export async function findVoice(voiceId) {
  return VOICE_OPTIONS.includes(voiceId) ? toVoice(voiceId) : null
}

export async function recordedPreview() {
  return null
}
