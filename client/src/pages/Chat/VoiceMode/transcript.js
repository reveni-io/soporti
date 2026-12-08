import { VOICE_PHASES } from '../hooks/useVoiceConversation/useVoiceConversation.js'
import { assistantText, toSpeakableText } from './speech-text.js'
import { describeStatus } from './voice-status.js'

export const SPEAKERS = { USER: 'user', ASSISTANT: 'assistant' }

const TRANSCRIBING_TEXT = 'Transcribing'
const HEARING_TEXT = 'Listening'
const ANSWERING_PHASES = new Set([VOICE_PHASES.THINKING, VOICE_PHASES.SPEAKING])

function entryOf(message) {
  if (message.role === SPEAKERS.USER) return { speaker: SPEAKERS.USER, text: message.content?.trim() ?? '' }

  return { speaker: SPEAKERS.ASSISTANT, text: toSpeakableText(assistantText(message)) }
}

function pendingEntry(voice, last) {
  if (voice.phase === VOICE_PHASES.TRANSCRIBING) return { speaker: SPEAKERS.USER, text: TRANSCRIBING_TEXT }
  if (voice.phase === VOICE_PHASES.LISTENING && voice.isHearingSpeech) {
    return { speaker: SPEAKERS.USER, text: HEARING_TEXT }
  }
  if (voice.phase === VOICE_PHASES.THINKING && last?.speaker !== SPEAKERS.ASSISTANT) {
    return { speaker: SPEAKERS.ASSISTANT, text: describeStatus(voice) }
  }

  return null
}

export function buildTranscript(messages, voice) {
  const entries = messages.map(entryOf).filter(entry => entry.text)
  const last = entries.at(-1)
  const pending = pendingEntry(voice, last)

  if (pending) return [...entries, { ...pending, isPending: true }]
  if (last?.speaker !== SPEAKERS.ASSISTANT || !ANSWERING_PHASES.has(voice.phase)) return entries

  return [...entries.slice(0, -1), { ...last, isLive: true }]
}
