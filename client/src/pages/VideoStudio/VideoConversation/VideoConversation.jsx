import { Fragment, useEffect, useRef } from 'react'
import Message from '../../../common/Message/Message.jsx'
import VideoComposer from './VideoComposer/VideoComposer.jsx'
import InstantChips from './InstantChips/InstantChips.jsx'
import { VIDEO_STAGES } from '../../../constants.js'
import { isComposing } from '../version-state.js'
import './VideoConversation.css'

const COMPOSER_PLACEHOLDERS = {
  [VIDEO_STAGES.DRAFTING]: 'Soporti is drafting the storyboard…',
  [VIDEO_STAGES.STORYBOARD]: 'Ask for changes to the storyboard…',
  [VIDEO_STAGES.PRODUCTION]: 'Request a change…',
}

const NEXT_VERSION_PLACEHOLDER = 'What should change in the next version?'
const NEXT_VERSION_LABEL = 'Add to the next version'
const KEPT_HINT = 'Your changes are kept for the next version: retry this one or send another change to start it.'
const OPEN_COMPOSER = { disabled: false, hint: null }

function composingState(video, latest) {
  const hint = video.pendingRequest
    ? `Added to the next version: it starts as soon as version ${latest.version} is ready.`
    : `Write here if something comes to mind: Soporti starts on it as soon as version ${latest.version} is ready.`

  return { disabled: false, placeholder: NEXT_VERSION_PLACEHOLDER, submitLabel: NEXT_VERSION_LABEL, hint }
}

function composerState(video) {
  const latest = video.versions[0]

  if (video.stage === VIDEO_STAGES.DRAFTING) return { ...OPEN_COMPOSER, disabled: true }
  if (video.stage !== VIDEO_STAGES.PRODUCTION || !latest) return OPEN_COMPOSER
  if (isComposing(latest)) return composingState(video, latest)
  if (video.pendingRequest) return { ...OPEN_COMPOSER, hint: KEPT_HINT }

  return OPEN_COMPOSER
}

function toChatMessage(message) {
  if (message.role === 'user') return message

  return { role: 'assistant', parts: [{ type: 'text', content: message.content }] }
}

export default function VideoConversation({
  video,
  token,
  instants,
  onRemoveInstant,
  onLogout,
  busy,
  onSend,
  onRetry,
  attachInputRef = null,
  onAttachableChange = null,
}) {
  const messagesRef = useRef(null)
  const isDrafting = video.stage === VIDEO_STAGES.DRAFTING
  const messageCount = video.messages.length
  const composer = composerState(video)

  useEffect(() => {
    const list = messagesRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messageCount])

  return (
    <section className="card video-conversation" aria-label="Conversation">
      <div className="video-conversation__messages" ref={messagesRef}>
        {video.messages.map(message => (
          <Fragment key={message.id}>
            {message.instants?.length > 0 && (
              <InstantChips instants={message.instants} label="Instants this message comments on" />
            )}
            <Message message={toChatMessage(message)} token={token} />
          </Fragment>
        ))}
      </div>

      {video.storyboardError && !isDrafting && (
        <div className="alert alert--error video-conversation__alert">
          <span>{video.storyboardError}</span>
          <button type="button" className="btn btn--secondary btn--sm" disabled={busy} onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {composer.hint && <p className="video-conversation__hint">{composer.hint}</p>}

      <VideoComposer
        placeholder={composer.placeholder ?? COMPOSER_PLACEHOLDERS[video.stage]}
        submitLabel={composer.submitLabel}
        disabled={composer.disabled}
        busy={busy}
        token={token}
        instants={instants}
        onRemoveInstant={onRemoveInstant}
        onLogout={onLogout}
        onSend={onSend}
        attachInputRef={attachInputRef}
        onAttachableChange={onAttachableChange}
      />
    </section>
  )
}
