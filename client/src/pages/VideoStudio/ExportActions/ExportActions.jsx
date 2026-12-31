import Icon from '../../../common/Icon/Icon.jsx'
import ProgressBar from '../../../common/ProgressBar/ProgressBar.jsx'
import { describeEta } from '../../../common/VideoStatusBadge/describe-eta.js'
import { isExporting } from '../version-state.js'
import ExportedActions from './ExportedActions/ExportedActions.jsx'
import './ExportActions.css'

const ICON_SIZE = 16

export default function ExportActions({ video, version, token, onLogout, busy, actions }) {
  if (isExporting(version)) {
    return <ExportProgress version={version} busy={busy} onCancel={() => actions.cancelExport(version.version)} />
  }
  if (version.hasVideo) {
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
      </div>
    )
  }

  return (
    <button
      type="button"
      className="btn btn--primary"
      disabled={busy}
      onClick={() => actions.exportVersion(version.version)}
    >
      <Icon name="download" size={ICON_SIZE} />
      Export MP4
    </button>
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
