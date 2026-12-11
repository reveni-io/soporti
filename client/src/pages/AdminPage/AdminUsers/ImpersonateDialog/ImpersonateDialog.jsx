import ModalFrame from '../../../../common/ModalFrame/ModalFrame.jsx'
import './ImpersonateDialog.css'

export default function ImpersonateDialog({ name, isStarting, error, onConfirm, onCancel }) {
  return (
    <ModalFrame title={`Impersonate ${name}`} className="impersonate-dialog" onClose={onCancel}>
      <p className="impersonate-dialog__text">
        For the next hour you see and use Soporti as {name}: their conversations, bots, skills and settings. What you do
        stays in their account, and they get no notification.
      </p>
      <p className="note">
        Their own connections stay off: Gmail, Calendar, Zendesk, Granola, the private Slack channels they are in and
        HubSpot replies. Nothing is sent in their name, and their scheduled questions and routines cannot be created or
        changed, since those run later with their connections.
      </p>

      {error && <p className="alert alert--error">{error}</p>}

      <div className="modal__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" disabled={isStarting} onClick={onConfirm}>
          {isStarting ? 'Opening...' : `Impersonate ${name}`}
        </button>
      </div>
    </ModalFrame>
  )
}
