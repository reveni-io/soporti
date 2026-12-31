import { useEffect, useState } from 'react'
import AttachmentField from '../../../../common/AttachmentField/AttachmentField.jsx'
import InstantChips from '../InstantChips/InstantChips.jsx'
import { useAttachments } from '../../../../hooks/useAttachments/useAttachments.js'
import { VIDEO_MAX_ATTACHMENTS } from '../../../../constants.js'
import './VideoComposer.css'

const TEXTAREA_ROWS = 3
const MESSAGE_MAX_LENGTH = 4000

export default function VideoComposer({
  placeholder,
  submitLabel = 'Send',
  disabled,
  busy,
  token,
  instants = [],
  onRemoveInstant,
  onLogout,
  onSend,
  attachInputRef = null,
  onAttachableChange = null,
}) {
  const [draft, setDraft] = useState('')
  const uploads = useAttachments(token, onLogout)
  const text = draft.trim()
  const isEmpty = !text && uploads.attachments.length === 0 && instants.length === 0
  const canAttach = !disabled && !busy && !uploads.isUploading && uploads.attachments.length < VIDEO_MAX_ATTACHMENTS

  useEffect(() => {
    onAttachableChange?.(canAttach)
  }, [canAttach, onAttachableChange])

  async function handleSubmit(event) {
    event.preventDefault()
    if (!(await onSend({ text, attachments: uploads.attachments }))) return

    setDraft('')
    uploads.clearAttachments()
  }

  return (
    <form className="video-composer" onSubmit={handleSubmit}>
      {instants.length > 0 && (
        <InstantChips instants={instants} label="Instants in this message" onRemove={onRemoveInstant} />
      )}
      <textarea
        className="textarea video-composer__input"
        aria-label="Message"
        rows={TEXTAREA_ROWS}
        maxLength={MESSAGE_MAX_LENGTH}
        placeholder={placeholder}
        value={draft}
        disabled={disabled}
        onChange={event => setDraft(event.target.value)}
      />
      <AttachmentField
        attachments={uploads.attachments}
        isUploading={uploads.isUploading}
        disabled={disabled || busy}
        error={uploads.error}
        token={token}
        onAddFiles={uploads.addFiles}
        onRemove={uploads.removeAttachment}
        inputRef={attachInputRef}
      >
        <button
          type="submit"
          className="btn btn--primary video-composer__send"
          disabled={disabled || busy || uploads.isUploading || isEmpty}
        >
          {submitLabel}
        </button>
      </AttachmentField>
    </form>
  )
}
