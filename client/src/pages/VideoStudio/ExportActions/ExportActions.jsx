import { useState } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import ProgressBar from '../../../common/ProgressBar/ProgressBar.jsx'
import { describeEta } from '../../../common/VideoStatusBadge/describe-eta.js'
import { isExporting } from '../version-state.js'
import ExportedActions from './ExportedActions/ExportedActions.jsx'
import './ExportActions.css'

const ICON_SIZE = 16

export default function ExportActions({ video, version, token, onLogout, busy, actions }) {
  const hasBurnedSubtitles = version.hasVideo && version.export.subtitles === true
  const [isBurningSubtitles, setIsBurningSubtitles] = useState(hasBurnedSubtitles)

  function handleExport() {
    actions.exportVersion(version.version, { subtitles: isBurningSubtitles })
  }

  if (isExporting(version)) {
    return <ExportProgress version={version} busy={busy} onCancel={() => actions.cancelExport(version.version)} />
  }

  const subtitlesToggle = version.hasSubtitles && (
    <SubtitlesToggle checked={isBurningSubtitles} disabled={busy} onChange={setIsBurningSubtitles} />
  )

  if (version.hasVideo && isBurningSubtitles === hasBurnedSubtitles) {
    return (
      <div className="export-actions">
        <ExportedActions
          key={version.version}
          video={video}
          version={version}
          token={token}
          onLogout={onLogout}
          busy={busy}
          onShare={actions.share}
        />
        {subtitlesToggle}
      </div>
    )
  }

  const exportButton = (
    <button type="button" className="btn btn--primary" disabled={busy} onClick={handleExport}>
      <Icon name="download" size={ICON_SIZE} />
      Export MP4
    </button>
  )

  if (!subtitlesToggle) return exportButton

  return (
    <div className="export-actions">
      {exportButton}
      {subtitlesToggle}
    </div>
  )
}

function SubtitlesToggle({ checked, disabled, onChange }) {
  return (
    <label className="export-actions__subtitles">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
      Burn in subtitles
    </label>
  )
}

function ExportProgress({ version, busy, onCancel }) {
  const percent = version.export.progress ?? 0

  return (
    <div className="export-actions">
      <div className="export-actions__progress" role="status">
        <p className="export-actions__status">
          <span className="export-actions__label">Exporting version {version.version}</span>
          <span>{describeEta(version.export.etaSeconds) ?? `${percent}%`}</span>
        </p>
        <ProgressBar value={percent} label="Export progress" />
      </div>
      <button
        type="button"
        className="btn btn--secondary btn--sm export-actions__cancel"
        disabled={busy}
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  )
}
