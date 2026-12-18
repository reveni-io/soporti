import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { MAX_PASSKEY_NAME_LENGTH } from '../../../../constants.js'
import { usePasskeys } from '../../hooks/usePasskeys/usePasskeys.js'
import { formatLastUsed } from '../ApiKeysTab/describe-api-key.js'
import './PasskeysTab.css'

const ICON_SIZE = 20
const DATE_FORMAT = { dateStyle: 'medium' }

export default function PasskeysTab({ token, onLogout }) {
  const { config, loadError, isSupported, saving, error, message, pendingId, confirmRemoval, add, remove } =
    usePasskeys(token, onLogout)

  if (loadError) {
    return (
      <p className="alert alert--error" role="alert">
        {loadError}
      </p>
    )
  }
  if (!config) return <p className="settings-modal__description">Loading passkeys…</p>

  const { passkeys, enabled, requiresSignIn } = config
  const showSignIn = requiresSignIn && (passkeys.length > 0 || (enabled && isSupported))

  return (
    <div className="settings-modal__panel passkeys-tab">
      <p className="settings-modal__description">
        Sign in without a password using your fingerprint, face, device PIN or security key.
      </p>

      {!enabled && <p className="note">An admin needs to enable passkeys in Authentication before you can use them.</p>}
      {enabled && !isSupported && (
        <p className="note">To add a passkey, open Soporti over HTTPS in a supported browser.</p>
      )}
      {showSignIn && (
        <div className="note passkeys-tab__notice">
          <p>To manage passkeys, sign out and sign in again, then return to Settings → Passkeys.</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onLogout}>
            Sign out
          </button>
        </div>
      )}

      <PasskeyList
        passkeys={passkeys}
        readOnly={requiresSignIn}
        saving={saving}
        pendingId={pendingId}
        onConfirm={confirmRemoval}
        onRemove={remove}
      />

      {error && !showSignIn && (
        <p role="alert" className="alert alert--error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="settings-modal__saved">
          {message}
        </p>
      )}
      {enabled && isSupported && !requiresSignIn && (
        <AddPasskey onAdd={add} saving={saving} disabled={Boolean(pendingId)} />
      )}
    </div>
  )
}

function PasskeyList({ passkeys, readOnly, saving, pendingId, onConfirm, onRemove }) {
  if (!passkeys.length) return <p className="passkeys-tab__meta">No passkeys yet.</p>

  return (
    <ul className="passkeys-tab__list">
      {passkeys.map(passkey => {
        return (
          <li className="passkeys-tab__item" key={passkey.id}>
            <div className="passkeys-tab__row">
              <Icon name="passkey" size={ICON_SIZE} />
              <div className="passkeys-tab__details">
                <strong>{passkey.name}</strong>
                <span className="passkeys-tab__meta passkeys-tab__dates">
                  <span>Added {new Date(passkey.createdAt).toLocaleDateString([], DATE_FORMAT)}</span>
                  <span>{formatLastUsed(passkey.lastUsedAt)}</span>
                </span>
              </div>
              {!readOnly && pendingId !== passkey.id && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={saving}
                  aria-label={`Remove ${passkey.name}`}
                  onClick={() => onConfirm(passkey.id)}
                >
                  Remove
                </button>
              )}
            </div>
            {!readOnly && pendingId === passkey.id && (
              <div className="passkeys-tab__notice">
                <p>
                  Remove this passkey from Soporti? You can delete the saved copy from your password manager separately.
                </p>
                <div className="passkeys-tab__actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={saving}
                    onClick={() => onConfirm(null)}
                  >
                    Cancel
                  </button>
                  <button type="button" className="btn btn--danger btn--sm" disabled={saving} onClick={onRemove}>
                    Remove passkey
                  </button>
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function AddPasskey({ onAdd, saving, disabled }) {
  const [name, setName] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    if (disabled || saving || !name.trim()) return

    if (await onAdd(name)) setName('')
  }

  return (
    <form className="passkeys-tab__form" onSubmit={handleSubmit}>
      <label className="passkeys-tab__label">
        Passkey name
        <input
          type="text"
          className="input"
          placeholder="e.g. Work laptop"
          autoComplete="off"
          required
          maxLength={MAX_PASSKEY_NAME_LENGTH}
          value={name}
          onChange={event => setName(event.target.value)}
          disabled={disabled || saving}
        />
      </label>
      <button className="btn btn--primary" type="submit" disabled={disabled || saving || !name.trim()}>
        {saving && !disabled ? 'Waiting for device…' : 'Add passkey'}
      </button>
    </form>
  )
}
