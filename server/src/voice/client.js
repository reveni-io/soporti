import { getOpenAIApiKey } from '../llm/settings.js'
import { SPEECH_SAMPLE_RATE } from '../constants.js'
import { getSpeechProvider } from './registry.js'
import { getSpeechProviderId, isVoiceEnabled } from './settings.js'
import { traceVoiceCall } from './tracing.js'
import { transcriptionUsage } from './usage.js'
import { pcmToWav } from './wav.js'
import { SpeechProviderError } from './speech-error.js'

const TRANSCRIPTIONS_URL = 'https://api.openai.com/v1/audio/transcriptions'
const TRANSCRIPTION_MODEL = 'gpt-transcribe'
const TRANSCRIPTION_SPAN = 'Voice transcription'
const SPEECH_SPAN = 'Voice speech'
const PREVIEW_SPAN = 'Voice preview'
const VOICEOVER_SPAN = 'Video voiceover'
const EMPTY_SPEECH_ERROR = 'The voice provider sent no audio. Try again in a moment.'
const WAV_CONTENT_TYPE = 'audio/wav'
const SAMPLES = {
  es: 'Hola, así sueno cuando leo las respuestas en voz alta.',
  en: 'Hi, this is how I sound when I read the answers aloud.',
  fr: 'Bonjour, voici ma voix quand je lis les réponses à voix haute.',
  de: 'Hallo, so klinge ich, wenn ich die Antworten vorlese.',
  it: 'Ciao, ecco come suono quando leggo le risposte ad alta voce.',
  pt: 'Olá, é assim que eu soo quando leio as respostas em voz alta.',
}
const SAMPLE_FALLBACK_LANGUAGE = 'en'
const BASE_LANGUAGE_CHARS = 2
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

async function speakTraced(provider, { spanName, text, language, voice, signal, onAudio, userId }) {
  const span = { name: `${spanName} (${provider.label})`, model: provider.model, userId, input: text }
  let bytes = 0

  function forward(chunk) {
    bytes += chunk.length
    onAudio(chunk)
  }

  return traceVoiceCall(span, async () => {
    const usage = await provider.speak({ text, language, voice, signal, onAudio: forward })

    return { result: undefined, output: describeSpeech(bytes), usage }
  })
}

async function collectSpeech(provider, options) {
  const chunks = []

  await speakTraced(provider, { ...options, onAudio: chunk => chunks.push(chunk) })

  return Buffer.concat(chunks)
}

export async function synthesizeSpeech(text, { signal, onAudio, userId, language }) {
  const provider = await activeSpeechProvider()

  return speakTraced(provider, { spanName: SPEECH_SPAN, text, language, signal, onAudio, userId })
}

export async function getActiveVoice() {
  const provider = await activeSpeechProvider()

  return { provider: provider.id, id: await provider.activeVoiceId() }
}

async function collectVoiceover(provider, options) {
  try {
    return await collectSpeech(provider, options)
  } catch (error) {
    if (error instanceof SpeechProviderError || options.signal?.aborted) throw error

    throw new SpeechProviderError(error.message)
  }
}

export async function recordSpeech(text, { voice, language, userId, signal }) {
  const pcm = await collectVoiceover(getSpeechProvider(voice.provider), {
    spanName: VOICEOVER_SPAN,
    text,
    language,
    voice: { id: voice.id },
    signal,
    userId,
  })

  if (pcm.length === 0) throw new SpeechProviderError(EMPTY_SPEECH_ERROR, { userMessage: EMPTY_SPEECH_ERROR })

  return pcm
}

export async function listVoices(providerId, filters) {
  return getSpeechProvider(providerId).listVoices(filters)
}

export async function findVoice(providerId, voiceId, { signal } = {}) {
  return getSpeechProvider(providerId).findVoice(voiceId, { signal })
}

function sampleFor(voice) {
  const base = String(voice.language ?? '')
    .slice(0, BASE_LANGUAGE_CHARS)
    .toLowerCase()
  const language = Object.hasOwn(SAMPLES, base) ? base : SAMPLE_FALLBACK_LANGUAGE

  return { language, text: SAMPLES[language] }
}

async function speakSample(provider, voice, { signal, userId }) {
  const sample = sampleFor(voice)
  const pcm = await collectSpeech(provider, {
    spanName: PREVIEW_SPAN,
    text: sample.text,
    language: sample.language,
    voice,
    signal,
    userId,
  })

  return { audio: pcmToWav(pcm, SPEECH_SAMPLE_RATE), contentType: WAV_CONTENT_TYPE }
}

export async function previewVoice(providerId, voiceId, { signal, userId }) {
  const provider = getSpeechProvider(providerId)
  const voice = await provider.findVoice(voiceId, { signal })

  if (!voice) return null

  const recorded = await provider.recordedPreview(voice, { signal })

  if (recorded) return recorded

  return speakSample(provider, voice, { signal, userId })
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

export async function isSpeechReady() {
  const { speechConfigured, speechSupported } = await getVoiceReadiness()

  return speechConfigured && speechSupported
}

export async function isVoiceAvailable() {
  const [enabled, readiness] = await Promise.all([isVoiceEnabled(), getVoiceReadiness()])

  return enabled && readiness.listeningConfigured && readiness.speechConfigured && readiness.speechSupported
}
