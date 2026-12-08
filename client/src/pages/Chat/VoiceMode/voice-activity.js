const MIN_SPEECH_LEVEL = 0.018
const NOISE_FACTOR = 3
const NOISE_ADAPT_RATE = 0.05
const MIN_NOISE_FLOOR = 0.003
const SPEECH_START_MS = 140
const SPEECH_END_SILENCE_MS = 950
const MAX_UTTERANCE_MS = 45_000
const IDLE_RESTART_MS = 30_000

export const VOICE_ACTIVITY_START = 'start'
export const VOICE_ACTIVITY_END = 'end'
export const VOICE_ACTIVITY_RESTART = 'restart'

export function initialVoiceActivity() {
  return { noiseFloor: MIN_NOISE_FLOOR, voicedMs: 0, silentMs: 0, utteranceMs: 0, idleMs: 0, isSpeaking: false }
}

export function speechThreshold(noiseFloor) {
  return Math.max(MIN_SPEECH_LEVEL, noiseFloor * NOISE_FACTOR)
}

function adaptNoiseFloor(state, level) {
  if (state.isSpeaking || level >= speechThreshold(state.noiseFloor)) return state.noiseFloor

  return Math.max(MIN_NOISE_FLOOR, state.noiseFloor + (level - state.noiseFloor) * NOISE_ADAPT_RATE)
}

function stepWhileSpeaking(state, isVoiced, elapsedMs) {
  const silentMs = isVoiced ? 0 : state.silentMs + elapsedMs
  const utteranceMs = state.utteranceMs + elapsedMs
  const next = { ...state, silentMs, utteranceMs }
  if (silentMs < SPEECH_END_SILENCE_MS && utteranceMs < MAX_UTTERANCE_MS) return { state: next, event: null }

  return { state: { ...initialVoiceActivity(), noiseFloor: state.noiseFloor }, event: VOICE_ACTIVITY_END }
}

function stepWhileWaiting(state, isVoiced, elapsedMs) {
  const voicedMs = isVoiced ? state.voicedMs + elapsedMs : Math.max(0, state.voicedMs - elapsedMs)
  if (voicedMs >= SPEECH_START_MS) {
    return {
      state: { ...state, voicedMs: 0, silentMs: 0, utteranceMs: voicedMs, idleMs: 0, isSpeaking: true },
      event: VOICE_ACTIVITY_START,
    }
  }

  const idleMs = state.idleMs + elapsedMs
  if (idleMs >= IDLE_RESTART_MS) return { state: { ...state, voicedMs, idleMs: 0 }, event: VOICE_ACTIVITY_RESTART }

  return { state: { ...state, voicedMs, idleMs }, event: null }
}

export function stepVoiceActivity(state, { level, elapsedMs }) {
  const isVoiced = level >= speechThreshold(state.noiseFloor)
  const adapted = { ...state, noiseFloor: adaptNoiseFloor(state, level) }

  if (state.isSpeaking) return stepWhileSpeaking(adapted, isVoiced, elapsedMs)

  return stepWhileWaiting(adapted, isVoiced, elapsedMs)
}
