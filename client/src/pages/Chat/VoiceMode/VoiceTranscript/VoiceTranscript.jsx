import Icon from '../../../../common/Icon/Icon.jsx'
import { useAutoScroll } from '../../hooks/useAutoScroll/useAutoScroll.js'
import { VOICE_PHASES } from '../../hooks/useVoiceConversation/useVoiceConversation.js'
import { buildTranscript, SPEAKERS } from '../transcript.js'
import './VoiceTranscript.css'

const GREETING = 'Ask anything out loud. I will answer here and keep the full transcript in the chat.'
const USER_LABEL = 'You'
const SCROLL_KEY = 'voice-transcript'

export default function VoiceTranscript({ messages, voice, name, onClose }) {
  const { scrollRef, contentRef } = useAutoScroll(SCROLL_KEY)
  const entries = buildTranscript(messages, voice)
  const isLive = voice.phase !== VOICE_PHASES.IDLE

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
          <TranscriptEntries entries={entries} name={name} />
          {voice.error && <p className="alert alert--error">{voice.error}</p>}
        </div>
      </div>
    </section>
  )
}

function TranscriptEntries({ entries, name }) {
  if (entries.length === 0) return <p className="voice-transcript__hint">{GREETING}</p>

  return (
    <ol className="voice-transcript__list">
      {entries.map((entry, index) => (
        <TranscriptEntry key={index} entry={entry} name={name} isLatest={index === entries.length - 1} />
      ))}
    </ol>
  )
}

function TranscriptEntry({ entry, name, isLatest }) {
  const isAssistant = entry.speaker === SPEAKERS.ASSISTANT
  const className = [
    'voice-transcript__entry',
    `voice-transcript__entry--${entry.speaker}`,
    isLatest && isAssistant && !entry.isPending && 'voice-transcript__entry--latest',
    entry.isPending && 'voice-transcript__entry--pending',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <li className={className}>
      <span className="voice-transcript__speaker">{isAssistant ? name : USER_LABEL}</span>
      <p className="voice-transcript__text">
        {entry.text}
        {entry.isLive && <span className="voice-transcript__caret" aria-hidden="true" />}
      </p>
    </li>
  )
}
