import { getOpenAIApiKey } from '../llm/settings.js'
import { SPEECH_SAMPLE_RATE } from '../constants.js'
import { getSpeechProvider } from './registry.js'
import { getSpeechProviderId, isVoiceEnabled } from './settings.js'
import { traceVoiceCall } from './tracing.js'
import { transcriptionUsage } from './usage.js'

const TRANSCRIPTIONS_URL = 'https://api.openai.com/v1/audio/transcriptions'
const TRANSCRIPTION_MODEL = 'gpt-transcribe'
const TRANSCRIPTION_SPAN = 'Voice transcription'
const SPEECH_SPAN = 'Voice speech'
const NOT_CONFIGURED_MESSAGE = 'Voice mode needs an OpenAI API key: configure it in /admin → LLM.'
const ERROR_DETAIL_CHARS = 200
const BYTES_PER_KB = 1024
const PCM_BYTES_PER_SECOND = SPEECH_SAMPLE_RATE * 2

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

function describeRecording(mimeType, audio) {
  return `${mimeType}, ${Math.round(audio.length / BYTES_PER_KB)} KB`
}

function describeSpeech(bytes) {
  return `${(bytes / PCM_BYTES_PER_SECOND).toFixed(1)} s of speech`
}

async function requestTranscription({ apiKey, audio, mimeType, extension }) {
  const form = new FormData()
  form.append('file', new Blob([audio], { type: mimeType }), `speech.${extension}`)
  form.append('model', TRANSCRIPTION_MODEL)

  const response = await fetch(TRANSCRIPTIONS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  if (!response.ok) throw await upstreamError(response)

  return response.json()
}

export async function transcribeSpeech({ audio, mimeType, extension, userId }) {
  const apiKey = await requireApiKey()
  const span = {
    name: TRANSCRIPTION_SPAN,
    model: TRANSCRIPTION_MODEL,
    userId,
    input: describeRecording(mimeType, audio),
  }

  return traceVoiceCall(span, async () => {
    const data = await requestTranscription({ apiKey, audio, mimeType, extension })
    const text = typeof data.text === 'string' ? data.text.trim() : ''

    return { result: text, output: text, usage: transcriptionUsage(data.usage) }
  })
}

async function activeSpeechProvider() {
  return getSpeechProvider(await getSpeechProviderId())
}

export async function synthesizeSpeech(text, { signal, onAudio, userId, language }) {
  const provider = await activeSpeechProvider()
  const span = { name: `${SPEECH_SPAN} (${provider.label})`, model: provider.model, userId, input: text }
  let bytes = 0

  function forward(chunk) {
    bytes += chunk.length
    onAudio(chunk)
  }

  return traceVoiceCall(span, async () => {
    const usage = await provider.speak({ text, language, signal, onAudio: forward })

    return { result: undefined, output: describeSpeech(bytes), usage }
  })
}

export async function prepareSpeech() {
  const provider = await activeSpeechProvider()

  await provider.prepare()
}

export async function getVoiceReadiness() {
  const provider = await activeSpeechProvider()
  const [openAIApiKey, speech] = await Promise.all([getOpenAIApiKey(), provider.speechReadiness()])

  return {
    listeningConfigured: Boolean(openAIApiKey),
    speechConfigured: speech.configured,
    speechSupported: speech.supported,
  }
}

export async function isVoiceAvailable() {
  const [enabled, readiness] = await Promise.all([isVoiceEnabled(), getVoiceReadiness()])

  return enabled && readiness.listeningConfigured && readiness.speechConfigured && readiness.speechSupported
}
