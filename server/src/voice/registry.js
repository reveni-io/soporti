import * as openai from './openai-speech.js'

const DEFAULT_SPEECH_PROVIDER = openai.id

const PROVIDERS = new Map([[openai.id, openai]])

export function getSpeechProvider(id) {
  return PROVIDERS.get(id) ?? PROVIDERS.get(DEFAULT_SPEECH_PROVIDER)
}
