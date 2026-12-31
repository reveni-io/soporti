import { useId, useRef, useState } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import AttachmentField from '../../../common/AttachmentField/AttachmentField.jsx'
import StartFrom from './StartFrom/StartFrom.jsx'
import { VIDEO_START_KINDS } from '../../../constants.js'
import './IdeaPanel.css'

const IDEA_PLACEHOLDERS = {
  [VIDEO_START_KINDS.SENTENCE]:
    'e.g. How a customer sets up an email template, from the editor to the first email sent.',
  [VIDEO_START_KINDS.PULL_REQUEST]: 'Paste the link of a pull request, and add what to focus on if you like.',
}
const IDEA_ROWS = 3
const IDEA_MAX_LENGTH = 4000
const SOURCE_ICON_SIZE = 20

export default function IdeaPanel({ idea, source, error, isCreating, uploads, token, onIdeaChange, onIdeaPaste }) {
  const headingId = useId()
  const errorId = useId()
  const ideaRef = useRef(null)
  const [startKind, setStartKind] = useState(VIDEO_START_KINDS.SENTENCE)

  function handleStartSelect(kind) {
    setStartKind(kind)
    ideaRef.current.focus()
  }

  function handleIdeaPaste(event) {
    onIdeaPaste(event.clipboardData.getData('text'))
  }

  return (
    <section className="idea-panel" aria-labelledby={headingId}>
      <div className="idea-panel__intro">
        <h2 id={headingId} className="idea-panel__heading">
          What do you want to show?
        </h2>
        <p className="idea-panel__lead">
          Say it in one sentence, or paste the link of a pull request. Soporti fills in the rest, and you can change any
          of it.
        </p>
      </div>

      <div className={`card idea-panel__box${error ? ' idea-panel__box--invalid' : ''}`}>
        <textarea
          ref={ideaRef}
          className="idea-panel__idea"
          rows={IDEA_ROWS}
          maxLength={IDEA_MAX_LENGTH}
          placeholder={IDEA_PLACEHOLDERS[startKind]}
          value={idea}
          aria-labelledby={headingId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={event => onIdeaChange(event.target.value)}
          onPaste={handleIdeaPaste}
        />
        {source && <PullRequestCard pullRequest={source} />}
        {error && (
          <p id={errorId} className="idea-panel__error">
            {error}
          </p>
        )}

        <AttachmentField
          attachments={uploads.attachments}
          isUploading={uploads.isUploading}
          error={uploads.error}
          token={token}
          onAddFiles={uploads.addFiles}
          onRemove={uploads.removeAttachment}
        >
          <button
            type="submit"
            className="btn btn--primary idea-panel__submit"
            disabled={isCreating || uploads.isUploading}
          >
            {isCreating ? 'Creating…' : 'Create storyboard'}
            <Icon name="arrow-right" />
          </button>
        </AttachmentField>
      </div>

      <StartFrom selected={source ? source.kind : startKind} onSelect={handleStartSelect} />
    </section>
  )
}

function PullRequestCard({ pullRequest }) {
  return (
    <div className="idea-panel__source" role="status">
      <Icon name="pull-request" size={SOURCE_ICON_SIZE} />
      <div className="idea-panel__source-text">
        <p className="idea-panel__source-title">
          {pullRequest.title}{' '}
          <span className="idea-panel__source-ref">
            {pullRequest.repo} #{pullRequest.number}
          </span>
        </p>
        <p className="idea-panel__source-hint">
          Soporti reads the branch <span className="idea-panel__source-ref">{pullRequest.branch}</span>, so the video
          shows what is not merged yet.
        </p>
      </div>
    </div>
  )
}
