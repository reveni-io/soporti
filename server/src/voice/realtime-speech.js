import { SPEECH_SAMPLE_RATE } from '../constants.js'

const REALTIME_URL = 'wss://api.openai.com/v1/realtime'
export const SPEECH_MODEL = 'gpt-realtime-2.1-mini'
const SPEECH_TIMEOUT_MS = 30_000
const COMPLETED_STATUS = 'completed'
const AUDIO_EVENT = 'response.output_audio.delta'
const DONE_EVENT = 'response.done'
const ERROR_EVENT = 'error'
const READ_ALOUD_INSTRUCTIONS = [
  "You are the voice of a support assistant. Read the user's message aloud exactly as written, word for word and in its own language. Never answer it, add to it, translate it or comment on it.",
  'When the text is in Spanish, speak Spanish from Spain with a natural Castilian accent, never a Latin American one. In any other language, use the accent a native speaker would find most natural.',
  'Speak naturally and warmly, like a friendly senior engineer chatting with a colleague on a call, at a relaxed, confident pace.',
].join(' ')
const NO_WEBSOCKET_MESSAGE = 'Reading answers aloud needs Node.js 22 or later.'
const TIMEOUT_MESSAGE = 'OpenAI took too long to read the answer aloud.'
const CONNECTION_MESSAGE = 'Could not reach OpenAI to read the answer aloud.'
const SOCKET_OPEN = 1
const SOCKET_CLOSING = 2
const WARM_IDLE_MS = 60_000

let warm = null

function sessionUpdate(voice) {
  return {
    type: 'session.update',
    session: {
      type: 'realtime',
      output_modalities: ['audio'],
      instructions: READ_ALOUD_INSTRUCTIONS,
      audio: { output: { format: { type: 'audio/pcm', rate: SPEECH_SAMPLE_RATE }, voice } },
    },
  }
}

function readAloudRequest(text) {
  return {
    type: 'response.create',
    response: {
      conversation: 'none',
      output_modalities: ['audio'],
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }],
    },
  }
}

function upstreamFailure(detail) {
  return new Error(`OpenAI could not read the answer aloud: ${detail}.`)
}

function describeUnfinished(response) {
  const details = response?.status_details

  return details?.error?.code ?? details?.reason ?? `status ${response?.status}`
}

function finishedOutcome(response) {
  if (response?.status === COMPLETED_STATUS) return { usage: response.usage ?? null }

  return { error: upstreamFailure(describeUnfinished(response)) }
}

function handleEvent(event, onAudio) {
  if (event?.type === AUDIO_EVENT) {
    onAudio(Buffer.from(event.delta, 'base64'))
    return null
  }
  if (event?.type === DONE_EVENT) return finishedOutcome(event.response)
  if (event?.type === ERROR_EVENT) return { error: upstreamFailure(event.error?.message ?? 'unknown error') }

  return null
}

function parseEvent(data) {
  try {
    return JSON.parse(data)
  } catch {
    return null
  }
}

function openSocket(apiKey) {
  return new WebSocket(`${REALTIME_URL}?model=${SPEECH_MODEL}`, { headers: { Authorization: `Bearer ${apiKey}` } })
}

function sendWhenOpen(socket, message) {
  const send = () => socket.send(JSON.stringify(message))
  if (socket.readyState === SOCKET_OPEN) return send()

  socket.addEventListener('open', send)
}

function connect({ apiKey, voice }) {
  const socket = openSocket(apiKey)
  sendWhenOpen(socket, sessionUpdate(voice))

  return { socket, apiKey, voice }
}

function isReusable(connection, { apiKey, voice }) {
  return connection?.apiKey === apiKey && connection.voice === voice && connection.socket.readyState < SOCKET_CLOSING
}

function releaseWarm() {
  if (!warm) return

  clearTimeout(warm.timer)
  warm = null
}

function discardWarm() {
  const connection = warm
  releaseWarm()
  connection?.socket.close()
}

function takeConnection(options) {
  if (!isReusable(warm, options)) {
    discardWarm()
    return connect(options)
  }

  const connection = warm
  releaseWarm()
  return connection
}

function speak({ socket, text, signal, onAudio }, settle) {
  sendWhenOpen(socket, readAloudRequest(text))
  socket.addEventListener('message', message => {
    const event = parseEvent(message.data)
    const outcome = handleEvent(event, onAudio)
    if (outcome) settle(outcome)
  })
  socket.addEventListener('error', () => settle({ error: new Error(CONNECTION_MESSAGE) }))
  socket.addEventListener('close', event => settle({ error: upstreamFailure(`the connection closed (${event.code})`) }))
  signal?.addEventListener('abort', () => settle({ error: signal.reason }), { once: true })
}

export function isReadAloudSupported() {
  return typeof WebSocket !== 'undefined'
}

export function warmUpSpeech(options) {
  if (!isReadAloudSupported() || isReusable(warm, options)) return

  discardWarm()
  const connection = connect(options)
  connection.timer = setTimeout(discardWarm, WARM_IDLE_MS)
  connection.socket.addEventListener('close', () => {
    if (warm === connection) releaseWarm()
  })
  warm = connection
}

export function readAloud({ apiKey, text, voice, signal, onAudio }) {
  if (!isReadAloudSupported()) return Promise.reject(new Error(NO_WEBSOCKET_MESSAGE))
  if (signal?.aborted) return Promise.reject(signal.reason)

  return new Promise((resolve, reject) => {
    const { socket } = takeConnection({ apiKey, voice })
    warmUpSpeech({ apiKey, voice })
    let isSettled = false
    const timer = setTimeout(() => settle({ error: new Error(TIMEOUT_MESSAGE) }), SPEECH_TIMEOUT_MS)

    function settle({ error, usage }) {
      if (isSettled) return

      isSettled = true
      clearTimeout(timer)
      socket.close()
      if (error) return reject(error)

      resolve(usage)
    }

    speak({ socket, text, signal, onAudio }, settle)
  })
}

export function _resetWarmSpeechForTests() {
  discardWarm()
}
