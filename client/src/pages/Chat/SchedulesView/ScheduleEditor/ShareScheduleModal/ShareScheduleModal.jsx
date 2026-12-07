import { generatePath } from 'react-router-dom'
import TeamShareModal from '../../../../../common/TeamShareModal/TeamShareModal.jsx'
import { ROUTES } from '../../../../../router/constants.js'
import { absoluteAppUrl, setScheduleShared } from '../../../../../services/services.js'

const SWITCH_DESCRIPTION =
  'Everyone signed in to this Soporti can see this query and read every answer, pause it and run it now. Only you can change or delete it. Each run still uses your own connections.'
const PRIVATE_NOTE = 'Only you can see this scheduled query.'

export default function ShareScheduleModal({ token, schedule, onChanged, onLogout, onClose }) {
  async function handleShare(nextShared) {
    await setScheduleShared(token, schedule.id, nextShared)
    await onChanged()
  }

  return (
    <TeamShareModal
      title="Share scheduled query"
      description={SWITCH_DESCRIPTION}
      privateNote={PRIVATE_NOTE}
      url={absoluteAppUrl(generatePath(ROUTES.SCHEDULE, { scheduleId: String(schedule.id) }))}
      isOwner={schedule.isOwner}
      shared={schedule.shared}
      onShare={handleShare}
      onLogout={onLogout}
      onClose={onClose}
    />
  )
}
