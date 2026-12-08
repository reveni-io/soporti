import { VOICE_PHASES } from '../hooks/useVoiceConversation/useVoiceConversation.js'

const PHASE_STATUS = {
  [VOICE_PHASES.IDLE]: 'Tap the microphone to start',
  [VOICE_PHASES.STARTING]: 'Connecting the microphone',
  [VOICE_PHASES.LISTENING]: 'Listening',
  [VOICE_PHASES.TRANSCRIBING]: 'Got it',
  [VOICE_PHASES.THINKING]: 'Thinking',
  [VOICE_PHASES.SPEAKING]: 'Speaking',
  [VOICE_PHASES.PAUSED]: 'Microphone muted',
}
const HEARING_STATUS = 'Go on, I am listening'

export const BUSY_PHASES = new Set([VOICE_PHASES.STARTING, VOICE_PHASES.TRANSCRIBING, VOICE_PHASES.THINKING])

export function describeStatus(voice) {
  if (voice.phase === VOICE_PHASES.THINKING && voice.activity) return voice.activity
  if (voice.phase === VOICE_PHASES.LISTENING && voice.isHearingSpeech) return HEARING_STATUS

  return PHASE_STATUS[voice.phase]
}
