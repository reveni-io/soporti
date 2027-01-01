import Icon from '../../../../common/Icon/Icon.jsx'
import './ReviewMark.css'

const MARK_SIZE = 16
const ICONS = { queued: 'clock', approved: 'check', failed: 'close', cancelled: 'close' }

export default function ReviewMark({ look }) {
  if (look === 'live') return <span className="review-mark review-mark--live" aria-hidden="true" />

  const icon = ICONS[look]
  if (!icon) return null

  return (
    <span className={`review-mark review-mark--${look}`} aria-hidden="true">
      <Icon name={icon} size={MARK_SIZE} />
    </span>
  )
}
