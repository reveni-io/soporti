import Icon from '../../../../common/Icon/Icon.jsx'
import Message from '../../../../common/Message/Message.jsx'
import { useAutoScroll } from '../../hooks/useAutoScroll/useAutoScroll.js'
import { VOICE_PHASES } from '../../hooks/useVoiceConversation/useVoiceConversation.js'
import { pendingUtterance } from '../transcript.js'
import './VoiceTranscript.css'

const GREETING = 'Ask anything out loud. I will answer here and keep the full transcript in the chat.'
const SCROLL_KEY = 'voice-transcript'

export default function VoiceTranscript({ messages, isLoading, voice, token, onLogout, onOpenArtifact, onClose }) {
  const { scrollRef, contentRef } = useAutoScroll(SCROLL_KEY)
  const pending = pendingUtterance(voice)
  const isLive = voice.phase !== VOICE_PHASES.IDLE
  const isEmpty = messages.length === 0 && !pending && !voice.error

  return (
    <section className="voice-transcript" aria-label="Transcript">
      <header className="voice-transcript__header">
        <h2 className="voice-transcript__title">Transcript</h2>
        {isLive && (
          <span className="voice-transcript__live">
            <span className="voice-transcript__live-dot" aria-hidden="true" />
            Live
          </span>
        )}
        <button type="button" className="voice-transcript__close" onClick={onClose} aria-label="Close voice mode">
          <Icon name="close" size={18} />
        </button>
      </header>

      <div ref={scrollRef} className="voice-transcript__scroll">
        <div ref={contentRef} className="voice-transcript__content">
          {isEmpty && <p className="voice-transcript__hint">{GREETING}</p>}
          {messages.map((message, index) => (
            <div key={index} className="voice-transcript__message">
              <Message
                message={message}
                isStreaming={isLoading && index === messages.length - 1}
                token={token}
                onOpenArtifact={onOpenArtifact}
                onLogout={onLogout}
              />
            </div>
          ))}
          {pending && (
            <div className="message message--user voice-transcript__pending">
              <p className="message__bubble message__bubble--user">{pending}</p>
            </div>
          )}
          {voice.error && <p className="alert alert--error">{voice.error}</p>}
        </div>
      </div>
    </section>
  )
}
