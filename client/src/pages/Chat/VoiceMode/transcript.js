import { VOICE_PHASES } from '../hooks/useVoiceConversation/useVoiceConversation.js'

const TRANSCRIBING_TEXT = 'Transcribing'
const HEARING_TEXT = 'Listening'

export function pendingUtterance(voice) {
  if (voice.phase === VOICE_PHASES.TRANSCRIBING) return TRANSCRIBING_TEXT
  if (voice.phase === VOICE_PHASES.LISTENING && voice.isHearingSpeech) return HEARING_TEXT

  return null
}
