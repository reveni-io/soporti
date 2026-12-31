import { SPEECH_SAMPLE_RATE } from '../constants.js'
import { cartesiaFailure, cartesiaRequest } from './cartesia-api.js'
import { getCartesiaApiKey, getCartesiaVoice, isCartesiaConfigured } from './settings.js'
import { SpeechProviderError } from './speech-error.js'
import { detectLanguage } from './speech-language.js'
import { downloadCartesiaPreview, findCartesiaVoice, listCartesiaVoices } from './cartesia-voices.js'

export const id = 'cartesia'
export const label = 'Cartesia'
export const model = 'sonic-3.6'

const SPEECH_PATH = '/tts/sse'
const OUTPUT_FORMAT = { container: 'raw', encoding: 'pcm_s16le', sample_rate: SPEECH_SAMPLE_RATE }
const SPEECH_TIMEOUT_MS = 30_000
const SPEAK_ACTION = 'read the answer aloud'
const CHUNK_EVENT = 'chunk'
const DONE_EVENT = 'done'
const ERROR_EVENT = 'error'
const TIMEOUT_ERROR = 'TimeoutError'
const FRAME_SEPARATOR_RE = /\r?\n\r?\n/
const LINE_SEPARATOR_RE = /\r?\n/
const DATA_PREFIX = 'data:'
const NO_KEY_MESSAGE = 'Cartesia needs its API key: save it in /admin → Voice.'
const NO_VOICE_MESSAGE = 'Reading answers aloud with Cartesia needs a voice: choose one in /admin → Voice.'
const CUT_SHORT_MESSAGE = 'Cartesia stopped before it finished reading the answer aloud.'
const TIMEOUT_MESSAGE = 'Cartesia took too long to read the answer aloud.'

function parseFrame(frame) {
  const data = frame
    .split(LINE_SEPARATOR_RE)
    .filter(line => line.startsWith(DATA_PREFIX))
    .map(line => line.slice(DATA_PREFIX.length).trim())
    .join('\n')

  if (!data) return null

  try {
    return JSON.parse(data)
  } catch {
    return null
  }
}

function speechRequest({ text, voice, language }) {
  const body = { model_id: model, transcript: text, voice: { id: voice.id }, output_format: OUTPUT_FORMAT }
  const spoken = language || detectLanguage(text) || voice.language

  if (!spoken) return body

  return { ...body, language: spoken }
}

function handleEvent(event, { apiKey, onAudio }) {
  if (event?.type === CHUNK_EVENT) {
    onAudio(Buffer.from(event.data, 'base64'))
    return false
  }
  if (event?.type === ERROR_EVENT) {
    throw cartesiaFailure({
      status: event.status_code,
      errorCode: event.error_code,
      detail: event.message ?? event.title,
      apiKey,
      action: SPEAK_ACTION,
    })
  }

  return event?.type === DONE_EVENT
}

async function readUntilDone(body, handle) {
  const decoder = new TextDecoder()
  let pending = ''

  for await (const bytes of body) {
    const frames = (pending + decoder.decode(bytes, { stream: true })).split(FRAME_SEPARATOR_RE)
    pending = frames.pop()

    if (frames.some(frame => handle(parseFrame(frame)))) return true
  }

  return handle(parseFrame(pending + decoder.decode()))
}

function withTimeout(signal) {
  const timeout = AbortSignal.timeout(SPEECH_TIMEOUT_MS)

  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

async function stream({ apiKey, request, signal, onAudio }) {
  const response = await cartesiaRequest(SPEECH_PATH, { apiKey, action: SPEAK_ACTION, body: request, signal })
  const finished = await readUntilDone(response.body, event => handleEvent(event, { apiKey, onAudio }))

  if (!finished) throw new SpeechProviderError(CUT_SHORT_MESSAGE)
}

export async function speechReadiness() {
  const [keyConfigured, voice] = await Promise.all([isCartesiaConfigured(), getCartesiaVoice()])

  return { configured: keyConfigured && Boolean(voice), supported: true }
}

async function requireApiKey() {
  const apiKey = await getCartesiaApiKey()

  if (!apiKey) throw new SpeechProviderError(NO_KEY_MESSAGE)

  return apiKey
}

export async function speak({ text, language, voice: chosen, signal, onAudio }) {
  const [apiKey, stored] = await Promise.all([requireApiKey(), getCartesiaVoice()])
  const voice = chosen ?? stored

  if (!voice) throw new SpeechProviderError(NO_VOICE_MESSAGE)

  try {
    await stream({ apiKey, request: speechRequest({ text, voice, language }), signal: withTimeout(signal), onAudio })
  } catch (err) {
    if (err.name === TIMEOUT_ERROR) throw new SpeechProviderError(TIMEOUT_MESSAGE)
    throw err
  }

  return { details: { characters: text.length } }
}

export async function activeVoiceId() {
  return (await getCartesiaVoice())?.id ?? null
}

export async function prepare() {}

export async function listVoices({ query, language, cursor }) {
  return listCartesiaVoices({ apiKey: await requireApiKey(), query, language, cursor })
}

export async function findVoice(voiceId, { signal } = {}) {
  return findCartesiaVoice({ apiKey: await requireApiKey(), voiceId, signal })
}

export async function recordedPreview(voice, { signal } = {}) {
  return downloadCartesiaPreview({ apiKey: await requireApiKey(), previewUrl: voice.previewUrl, signal })
}
