import ModalFrame from '../../../../../common/ModalFrame/ModalFrame.jsx'
import { useScheduleSharing } from '../../../hooks/useScheduleSharing/useScheduleSharing.js'
import { sharedWithLabel } from '../../schedule-status.js'
import PeoplePicker from './PeoplePicker/PeoplePicker.jsx'
import './ShareScheduleModal.css'

const INTRO =
  'Pick who can see this query. They read every answer and can pause it and run it now. Only you can change or delete it, and each run still uses your own connections.'
const PRIVATE_SUMMARY = 'Only you can see this scheduled query.'

function sharingSummary(count) {
  return count === 0 ? PRIVATE_SUMMARY : `${sharedWithLabel(count)}.`
}

export default function ShareScheduleModal({ token, schedule, onChanged, onLogout, onClose }) {
  const sharing = useScheduleSharing({ token, scheduleId: schedule.id, onLogout })

  async function handleSave() {
    if (!(await sharing.save())) return

    await onChanged()
    onClose()
  }

  if (sharing.loading) {
    return (
      <ShareFrame onClose={onClose}>
        <p className="share-schedule-modal__status">Loading people…</p>
      </ShareFrame>
    )
  }
  if (sharing.error) {
    return (
      <ShareFrame onClose={onClose}>
        <p className="alert alert--error">{sharing.error}</p>
        <CloseActions onClose={onClose} />
      </ShareFrame>
    )
  }
  if (sharing.people.length === 0) {
    return (
      <ShareFrame onClose={onClose}>
        <p className="share-schedule-modal__status">Nobody else has signed in to this Soporti yet.</p>
        <CloseActions onClose={onClose} />
      </ShareFrame>
    )
  }

  return (
    <ShareFrame onClose={onClose}>
      <PeoplePicker people={sharing.people} selectedIds={sharing.selectedIds} onToggle={sharing.toggle} />
      <p className="share-schedule-modal__summary">{sharingSummary(sharing.selectedIds.length)}</p>
      {sharing.saveError && (
        <p className="alert alert--error" role="alert">
          {sharing.saveError}
        </p>
      )}
      <div className="modal__actions">
        <button type="button" className="btn btn--secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={!sharing.isChanged || sharing.saving}
          onClick={handleSave}
        >
          {sharing.saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </ShareFrame>
  )
}

function ShareFrame({ onClose, children }) {
  return (
    <ModalFrame title="Share scheduled query" className="share-schedule-modal" onClose={onClose}>
      <p className="share-schedule-modal__intro">{INTRO}</p>
      {children}
    </ModalFrame>
  )
}

function CloseActions({ onClose }) {
  return (
    <div className="modal__actions">
      <button type="button" className="btn btn--secondary" onClick={onClose}>
        Close
      </button>
    </div>
  )
}
