import { useState } from 'react'
import { Link } from 'react-router-dom'
import VideoMeta from '../../../common/VideoMeta/VideoMeta.jsx'
import Icon from '../../../common/Icon/Icon.jsx'
import VideoSteps from '../../../common/VideoSteps/VideoSteps.jsx'
import { VIDEO_STAGES, VIDEO_STEPS } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import './StudioHeader.css'

const BACK_ICON_SIZE = 20
const PRODUCTION_STEPS = [VIDEO_STEPS.BRIEF, VIDEO_STEPS.STORYBOARD, VIDEO_STEPS.VIDEO]
const STORYBOARD_STEPS = [VIDEO_STEPS.BRIEF]

export default function StudioHeader({
  video,
  durationSeconds = video.brief.durationSeconds,
  step,
  busy,
  onStep,
  onDelete,
  children,
}) {
  const reachable = video.stage === VIDEO_STAGES.PRODUCTION ? PRODUCTION_STEPS : STORYBOARD_STEPS

  return (
    <header className="studio-header">
      <Link className="studio-header__back page-back" to={ROUTES.VIDEOS} aria-label="Back to videos">
        <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
        <span className="page-back__label">&larr; Videos</span>
      </Link>

      <div className="studio-header__heading">
        <h1 className="studio-header__title">{video.title}</h1>
        <VideoMeta format={video.brief.format} durationSeconds={durationSeconds} />
      </div>

      <VideoSteps current={step} reachable={reachable} onSelect={onStep} />

      {children && <div className="studio-header__actions">{children}</div>}
      <DeleteControl busy={busy} onDelete={onDelete} />
    </header>
  )
}

function DeleteControl({ busy, onDelete }) {
  const [isConfirming, setIsConfirming] = useState(false)

  if (!isConfirming) {
    return (
      <button type="button" className="btn btn--secondary btn--sm" onClick={() => setIsConfirming(true)}>
        Delete
      </button>
    )
  }

  return (
    <div className="studio-header__confirm">
      <span className="studio-header__confirm-text">Delete this video?</span>
      <button type="button" className="btn btn--danger btn--sm" disabled={busy} onClick={onDelete}>
        Yes, delete
      </button>
      <button type="button" className="btn btn--secondary btn--sm" onClick={() => setIsConfirming(false)}>
        Cancel
      </button>
    </div>
  )
}
