import Icon from '../../../common/Icon/Icon.jsx'
import ProgressBar from '../../../common/ProgressBar/ProgressBar.jsx'
import { useVideoDownload } from '../hooks/useVideoDownload/useVideoDownload.js'
import { describeEta } from '../../../common/VideoStatusBadge/describe-eta.js'
import { isExporting, videoFileName } from '../version-state.js'
import './ExportActions.css'

const ICON_SIZE = 16

export default function ExportActions({ video, version, token, onLogout, busy, actions }) {
  if (isExporting(version)) {
    return <ExportProgress version={version} busy={busy} onCancel={() => actions.cancelExport(version.version)} />
  }
  if (version.hasVideo) {
    return (
      <ExportedActions
        key={version.version}
        video={video}
        version={version}
        token={token}
        onLogout={onLogout}
        busy={busy}
        actions={actions}
      />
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

function ExportedActions({ video, version, token, onLogout, busy, actions }) {
  const { download, downloading, error } = useVideoDownload({ token, videoId: video.id, onLogout })

  function handleDownload() {
    download(version.version, videoFileName(video.title, version.version))
  }

  return (
    <div className="export-actions">
      {error && <span className="export-actions__error">{error}</span>}
      <button
        type="button"
        className="btn btn--secondary"
        disabled={busy}
        onClick={() => actions.share(version.version)}
      >
        <Icon name="copy" size={ICON_SIZE} />
        Copy link
      </button>
      <button type="button" className="btn btn--primary" disabled={downloading} onClick={handleDownload}>
        <Icon name="download" size={ICON_SIZE} />
        Download MP4
      </button>
    </div>
  )
}
