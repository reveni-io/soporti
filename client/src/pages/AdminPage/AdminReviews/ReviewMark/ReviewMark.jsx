import Icon from '../../../../common/Icon/Icon.jsx'
import {
  REVIEW_MARK_APPROVED,
  REVIEW_MARK_CANCELLED,
  REVIEW_MARK_FAILED,
  REVIEW_MARK_LIVE,
  REVIEW_MARK_QUEUED,
} from '../../../../constants.js'
import './ReviewMark.css'

const MARK_SIZE = 16
const ICONS = {
  [REVIEW_MARK_QUEUED]: 'clock',
  [REVIEW_MARK_APPROVED]: 'check',
  [REVIEW_MARK_FAILED]: 'close',
  [REVIEW_MARK_CANCELLED]: 'close',
}

export default function ReviewMark({ look }) {
  if (look === REVIEW_MARK_LIVE) return <span className="review-mark review-mark--live" aria-hidden="true" />

  const icon = ICONS[look]

  if (!icon) return null

  return (
    <span className={`review-mark review-mark--${look}`} aria-hidden="true">
      <Icon name={icon} size={MARK_SIZE} />
    </span>
  )
}
