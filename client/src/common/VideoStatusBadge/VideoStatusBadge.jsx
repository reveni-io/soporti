import { describeEta } from './describe-eta.js'
import './VideoStatusBadge.css'

const STATUS_LABELS = {
  drafting: 'Writing the storyboard',
  storyboard: 'Storyboard to check',
  queued: 'Waiting to start',
  running: 'Making',
  ready: 'Ready',
  failed: "Couldn't finish",
  cancelled: 'Cancelled',
}

const STATUS_MODIFIERS = {
  storyboard: 'badge--warning',
  ready: 'badge--success',
  failed: 'badge--warning',
}

const RUNNING_STATUS = 'running'

function describeStatus(status, etaSeconds) {
  const label = STATUS_LABELS[status] ?? status
  const eta = status === RUNNING_STATUS ? describeEta(etaSeconds) : null

  return eta ? `${label}, ${eta.toLowerCase()}` : label
}

export default function VideoStatusBadge({ status, etaSeconds }) {
  const classes = ['badge', 'video-status-badge', STATUS_MODIFIERS[status]].filter(Boolean).join(' ')

  return <span className={classes}>{describeStatus(status, etaSeconds)}</span>
}
