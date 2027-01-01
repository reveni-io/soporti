import AttachmentChip from '../AttachmentChip/AttachmentChip.jsx'
import Icon from '../Icon/Icon.jsx'
import { ATTACHMENT_ACCEPT, VIDEO_MAX_ATTACHMENTS } from '../../constants.js'
import './AttachmentField.css'

export default function AttachmentField({
  attachments,
  isUploading,
  disabled = false,
  error,
  token,
  onAddFiles,
  onRemove,
  inputRef = null,
  children,
}) {
  const isLocked = disabled || isUploading || attachments.length >= VIDEO_MAX_ATTACHMENTS

  function handleFilesSelected(event) {
    onAddFiles(event.target.files)
    event.target.value = ''
  }

  return (
    <div className="attachment-field">
      {attachments.length > 0 && (
        <ul className="attachment-field__list" aria-label="Attachments">
          {attachments.map((attachment, index) => (
            <AttachmentChip
              key={`${attachment.name}-${index}`}
              attachment={attachment}
              token={token}
              onRemove={() => onRemove(index)}
            />
          ))}
        </ul>
      )}

      {error && <p className="alert alert--error attachment-field__error">{error}</p>}

      <div className="attachment-field__bar">
        <label className={`btn btn--secondary${isLocked ? ' attachment-field__button--locked' : ''}`}>
          <Icon name="paperclip" />
          {isUploading ? 'Uploading…' : 'Attach files'}
          <input
            ref={inputRef}
            type="file"
            className="attachment-field__input"
            accept={ATTACHMENT_ACCEPT}
            multiple
            disabled={isLocked}
            aria-label="Attach files"
            onChange={handleFilesSelected}
          />
        </label>
        <span className="attachment-field__hint">Logos, screenshots or documents, up to {VIDEO_MAX_ATTACHMENTS}</span>
        {children}
      </div>
    </div>
  )
}
