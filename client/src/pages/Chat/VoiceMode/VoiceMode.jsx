import { useRef, useState } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import VoiceOrb from '../../../common/VoiceOrb/VoiceOrb.jsx'
import { useEscapeKey } from '../../../hooks/useEscapeKey/useEscapeKey.js'
import { useLevelMeter } from '../hooks/useLevelMeter/useLevelMeter.js'
import { VOICE_PHASES } from '../hooks/useVoiceConversation/useVoiceConversation.js'
import VoiceAvatar from './VoiceAvatar/VoiceAvatar.jsx'
import VoiceTranscript from './VoiceTranscript/VoiceTranscript.jsx'
import { BUSY_PHASES, describeStatus } from './voice-status.js'
import './VoiceMode.css'

const DEFAULT_NAME = 'Soporti'
const LEVEL_BAR_COUNT = 5
const INTERRUPTIBLE_PHASES = new Set([VOICE_PHASES.THINKING, VOICE_PHASES.SPEAKING, VOICE_PHASES.TRANSCRIBING])

export default function VoiceMode({
  voice,
  messages,
  isLoading,
  avatarVersion,
  title,
  token,
  onLogout,
  onOpenArtifact,
  onClose,
}) {
  const stageRef = useRef(null)
  const [hasAvatarFailed, setHasAvatarFailed] = useState(false)
  useLevelMeter(stageRef, voice.readActivity)
  useEscapeKey(onClose)

  const showsAvatar = Boolean(avatarVersion) && !hasAvatarFailed
  const isBusy = BUSY_PHASES.has(voice.phase)
  const name = title || DEFAULT_NAME

  return (
    <div
      className={`voice-mode voice-mode--${voice.phase}`}
      data-theme="dark"
      role="dialog"
      aria-modal="true"
      aria-label="Voice mode"
    >
      <section ref={stageRef} className="voice-mode__stage" aria-label={name}>
        {showsAvatar ? (
          <VoiceAvatar
            token={token}
            onLogout={onLogout}
            version={avatarVersion}
            readSpeech={voice.readSpeech}
            isThinking={isBusy}
            onUnavailable={() => setHasAvatarFailed(true)}
          />
        ) : (
          <VoiceOrb phase={voice.phase} isThinking={isBusy} readLevel={voice.readActivity} />
        )}

        <p className={`voice-mode__status${isBusy ? ' voice-mode__status--busy' : ''}`} aria-live="polite">
          <span className="voice-mode__status-dot" aria-hidden="true" />
          {describeStatus(voice)}
        </p>

        <p className="voice-mode__name">
          <LevelBars />
          {name}
        </p>

        <footer className="voice-mode__controls">
          <button
            type="button"
            className={`voice-mode__control${voice.isMuted ? ' voice-mode__control--active' : ''}`}
            onClick={voice.toggleMute}
            aria-pressed={voice.isMuted}
            aria-label={voice.isMuted ? 'Unmute the microphone' : 'Mute the microphone'}
            disabled={voice.phase === VOICE_PHASES.IDLE}
          >
            <Icon name={voice.isMuted ? 'mic-off' : 'mic'} size={20} />
          </button>

          <MainControl voice={voice} />

          <button
            type="button"
            className="voice-mode__control voice-mode__control--end"
            onClick={onClose}
            aria-label="End voice mode"
          >
            <Icon name="phone-off" size={20} />
          </button>
        </footer>
      </section>

      <VoiceTranscript
        messages={messages}
        isLoading={isLoading}
        voice={voice}
        token={token}
        onLogout={onLogout}
        onOpenArtifact={onOpenArtifact}
        onClose={onClose}
      />
    </div>
  )
}

function LevelBars() {
  return (
    <span className="voice-mode__bars" aria-hidden="true">
      {Array.from({ length: LEVEL_BAR_COUNT }, (_, index) => (
        <span key={index} />
      ))}
    </span>
  )
}

function MainControl({ voice }) {
  if (voice.phase === VOICE_PHASES.IDLE) {
    return (
      <button type="button" className="voice-mode__main" onClick={voice.start} aria-label="Start talking">
        <Icon name="mic" size={22} />
      </button>
    )
  }

  if (INTERRUPTIBLE_PHASES.has(voice.phase)) {
    return (
      <button
        type="button"
        className="voice-mode__main voice-mode__main--stop"
        onClick={voice.interrupt}
        aria-label="Interrupt"
      >
        <Icon name="square" size={16} strokeWidth={0} />
      </button>
    )
  }

  return (
    <span className="voice-mode__main voice-mode__main--listening" aria-hidden="true">
      <LevelBars />
    </span>
  )
}
