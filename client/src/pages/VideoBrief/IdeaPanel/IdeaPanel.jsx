import { useId } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import AttachmentField from '../../../common/AttachmentField/AttachmentField.jsx'
import './IdeaPanel.css'

const IDEA_PLACEHOLDER = 'e.g. How a customer sets up an email template, from the editor to the first email sent.'
const IDEA_ROWS = 3
const IDEA_MAX_LENGTH = 4000

export default function IdeaPanel({ idea, error, isCreating, uploads, token, onIdeaChange, onIdeaPaste }) {
  const headingId = useId()
  const errorId = useId()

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
          Say it in one sentence. Soporti fills in the rest, and you can change any of it.
        </p>
      </div>

      <div className={`card idea-panel__box${error ? ' idea-panel__box--invalid' : ''}`}>
        <textarea
          className="idea-panel__idea"
          rows={IDEA_ROWS}
          maxLength={IDEA_MAX_LENGTH}
          placeholder={IDEA_PLACEHOLDER}
          value={idea}
          aria-labelledby={headingId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={event => onIdeaChange(event.target.value)}
          onPaste={handleIdeaPaste}
        />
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
    </section>
  )
}
