import * as cartesia from './cartesia-speech.js'
import * as openai from './openai-speech.js'

const DEFAULT_SPEECH_PROVIDER = openai.id

export const CARTESIA_SPEECH_PROVIDER = cartesia.id

const PROVIDERS = new Map([
  [openai.id, openai],
  [cartesia.id, cartesia],
])

export function listSpeechProviders() {
  return [...PROVIDERS.values()].map(provider => ({ id: provider.id, label: provider.label }))
}

export function isKnownSpeechProvider(id) {
  return PROVIDERS.has(id)
}

export function getSpeechProvider(id) {
  return PROVIDERS.get(id) ?? PROVIDERS.get(DEFAULT_SPEECH_PROVIDER)
}
