import TeamShareModal from '../../../common/TeamShareModal/TeamShareModal.jsx'
import { absoluteAppUrl } from '../../../services/services.js'
import { dashboardPath } from '../dashboard-path.js'

const SWITCH_DESCRIPTION =
  'Everyone signed in to this Soporti can open this dashboard and edit it: add charts, change the SQL, move and delete cards.'
const PRIVATE_NOTE = 'Only you can see this dashboard.'

export default function ShareDashboardModal({ dashboard, onUpdate, onClose }) {
  function handleShare(nextShared) {
    return onUpdate(dashboard.id, { shared: nextShared })
  }

  return (
    <TeamShareModal
      title="Share dashboard"
      description={SWITCH_DESCRIPTION}
      privateNote={PRIVATE_NOTE}
      teammateNote={`Shared with the team by ${dashboard.ownerName}. Everyone signed in can edit it.`}
      url={absoluteAppUrl(dashboardPath(dashboard.id))}
      isOwner={dashboard.isOwner}
      shared={dashboard.shared}
      onShare={handleShare}
      onClose={onClose}
    />
  )
}
