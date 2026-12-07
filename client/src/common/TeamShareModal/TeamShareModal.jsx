import { useId, useState } from 'react'
import CopyButton from '../CopyButton/CopyButton.jsx'
import ModalFrame from '../ModalFrame/ModalFrame.jsx'
import { useSaveField } from '../../hooks/useSaveField/useSaveField.js'
import './TeamShareModal.css'

const SWITCH_LABEL = 'Share with the team'

export default function TeamShareModal({
  title,
  description,
  privateNote,
  teammateNote,
  url,
  isOwner,
  shared,
  onShare,
  onLogout,
  onClose,
}) {
  const [requestedShared, setRequestedShared] = useState(null)
  const { saving, error, save } = useSaveField(onLogout)

  const isShared = requestedShared ?? shared

  async function handleToggle(event) {
    const nextShared = event.target.checked

    setRequestedShared(nextShared)
    await save(() => onShare(nextShared))
    setRequestedShared(null)
  }

  return (
    <ModalFrame title={title} className="team-share-modal" onClose={onClose}>
      {isOwner && (
        <ShareSwitch description={description} checked={isShared} disabled={saving} onChange={handleToggle} />
      )}
      {!isOwner && <p className="team-share-modal__text">{teammateNote}</p>}

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      {isShared && <ShareLink url={url} />}
      {!isShared && <p className="team-share-modal__note">{privateNote}</p>}

      <div className="modal__actions">
        <button type="button" className="btn btn--secondary" onClick={onClose}>
          Done
        </button>
      </div>
    </ModalFrame>
  )
}

function ShareSwitch({ description, checked, disabled, onChange }) {
  const labelId = useId()
  const descriptionId = useId()

  return (
    <label className="team-share-modal__switch-row">
      <span className="team-share-modal__switch-copy">
        <span id={labelId} className="team-share-modal__label">
          {SWITCH_LABEL}
        </span>
        <span id={descriptionId} className="team-share-modal__description">
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="team-share-modal__switch"
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
    </label>
  )
}

function ShareLink({ url }) {
  const inputId = useId()

  return (
    <div className="team-share-modal__link">
      <label className="team-share-modal__label" htmlFor={inputId}>
        Link
      </label>
      <div className="team-share-modal__link-row">
        <input
          id={inputId}
          className="input team-share-modal__url"
          value={url}
          readOnly
          onFocus={event => event.target.select()}
        />
        <CopyButton text={url} ariaLabel="Copy link" />
      </div>
    </div>
  )
}
