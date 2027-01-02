import { REVIEW_SEVERITY_CRITICAL, REVIEW_SEVERITY_MAJOR } from '../../../../constants.js'

const LOOKS = {
  [REVIEW_SEVERITY_CRITICAL]: 'badge badge--critical',
  [REVIEW_SEVERITY_MAJOR]: 'badge badge--warning',
}

export default function SeverityBadge({ severity, children }) {
  return <span className={LOOKS[severity] ?? 'badge'}>{children}</span>
}
