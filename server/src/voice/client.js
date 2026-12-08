import { getOpenAIApiKey } from '../llm/settings.js'
import { readAloud, warmUpSpeech } from './realtime-speech.js'
import { getVoice } from './settings.js'

const TRANSCRIPTIONS_URL = 'https://api.openai.com/v1/audio/transcriptions'
const TRANSCRIPTION_MODEL = 'gpt-transcribe'
const NOT_CONFIGURED_MESSAGE = 'Voice mode needs an OpenAI API key: configure it in /admin → LLM.'
const ERROR_DETAIL_CHARS = 200

async function requireApiKey() {
  const apiKey = await getOpenAIApiKey()
  if (!apiKey) throw new Error(NOT_CONFIGURED_MESSAGE)

  return apiKey
}

async function upstreamError(response) {
  const detail = await response.text().catch(() => '')

  return new Error(
    `OpenAI could not transcribe the audio (HTTP ${response.status}): ${detail.slice(0, ERROR_DETAIL_CHARS)}`
  )
}

export async function transcribeSpeech({ audio, mimeType, extension }) {
  const apiKey = await requireApiKey()
  const form = new FormData()
  form.append('file', new Blob([audio], { type: mimeType }), `speech.${extension}`)
  form.append('model', TRANSCRIPTION_MODEL)

  const response = await fetch(TRANSCRIPTIONS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  if (!response.ok) throw await upstreamError(response)

  const data = await response.json()
  return typeof data.text === 'string' ? data.text.trim() : ''
}

export async function synthesizeSpeech(text, { signal, onAudio }) {
  const [apiKey, voice] = await Promise.all([requireApiKey(), getVoice()])

  return readAloud({ apiKey, text, voice, signal, onAudio })
}

export async function prepareSpeech() {
  const [apiKey, voice] = await Promise.all([getOpenAIApiKey(), getVoice()])
  if (!apiKey) return

  warmUpSpeech({ apiKey, voice })
}
