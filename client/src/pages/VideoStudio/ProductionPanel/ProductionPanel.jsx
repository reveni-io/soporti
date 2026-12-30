import { useState } from 'react'
import ProgressBar from '../../../common/ProgressBar/ProgressBar.jsx'
import GenerationView from './GenerationView/GenerationView.jsx'
import ReadyView from './ReadyView/ReadyView.jsx'
import LivePreview from './LivePreview/LivePreview.jsx'
import { describeEta } from '../../../common/VideoStatusBadge/describe-eta.js'
import { VERSION_STATUSES, estimateQueueMinutes, isExporting } from '../version-state.js'
import './ProductionPanel.css'

const FAILURE_FALLBACKS = {
  [VERSION_STATUSES.FAILED]: 'This version failed.',
  [VERSION_STATUSES.CANCELLED]: 'This version was cancelled.',
}

const VIEWS = {
  [VERSION_STATUSES.QUEUED]: QueuedView,
  [VERSION_STATUSES.RUNNING]: GenerationView,
  [VERSION_STATUSES.READY]: ReadyView,
  [VERSION_STATUSES.FAILED]: FailedView,
  [VERSION_STATUSES.CANCELLED]: FailedView,
}

function viewFor(version) {
  if (version.status === VERSION_STATUSES.READY && !version.hasVideo) return PreviewView

  return VIEWS[version.status]
}

export default function ProductionPanel({ video, token, onLogout, busy, actions }) {
  const [selectedNumber, setSelectedNumber] = useState(null)
  const { versions } = video

  if (versions.length === 0) return <p className="production-panel__note">Preparing the first version…</p>

  const [latest] = versions
  const version = versions.find(candidate => candidate.version === selectedNumber) ?? latest
  const View = viewFor(version)

  return (
    <div className="production-panel">
      {versions.length > 1 && (
        <VersionTabs versions={versions} selected={version.version} onSelect={setSelectedNumber} />
      )}

      <View
        key={version.version}
        video={video}
        version={version}
        isLatest={version === latest}
        token={token}
        onLogout={onLogout}
        busy={busy}
        actions={actions}
      />
    </div>
  )
}

function VersionTabs({ versions, selected, onSelect }) {
  const oldestFirst = [...versions].reverse()

  return (
    <div className="production-panel__tabs" role="tablist" aria-label="Versions">
      {oldestFirst.map(({ version }) => (
        <button
          key={version}
          type="button"
          role="tab"
          aria-selected={version === selected}
          className={`production-panel__tab${version === selected ? ' production-panel__tab--selected' : ''}`}
          onClick={() => onSelect(version)}
        >
          v{version}
        </button>
      ))}
    </div>
  )
}

function QueuedView({ video, isLatest, busy, actions }) {
  if (!isLatest) {
    return (
      <p className="production-panel__lead">This version is queued: it starts once the videos ahead of it are done.</p>
    )
  }

  return (
    <div className="production-panel__view">
      <p className="production-panel__lead">
        Another video is being generated. Yours starts in about {estimateQueueMinutes(video.queuePosition)} min.
      </p>
      <div>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={actions.cancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function PreviewView({ video, version, token, onLogout, busy, actions }) {
  return (
    <div className="production-panel__view">
      <LivePreview
        token={token}
        videoId={video.id}
        version={version.version}
        format={video.brief.format}
        onLogout={onLogout}
      />
      <p className="production-panel__note">This is the live preview. You only need the MP4 to download or share it.</p>
      <ExportState version={version} busy={busy} onExport={() => actions.exportVersion(version.version)} />
    </div>
  )
}

function ExportState({ version, busy, onExport }) {
  const { progress, etaSeconds, error } = version.export

  if (isExporting(version)) {
    const percent = progress ?? 0

    return (
      <div className="production-panel__export">
        <ProgressBar value={percent} label="Export progress" />
        <p className="production-panel__note">
          {[`Exporting the MP4 · ${percent}%`, describeEta(etaSeconds)].filter(Boolean).join(' · ')}
        </p>
      </div>
    )
  }

  return (
    <div className="production-panel__export">
      {version.export.status === VERSION_STATUSES.FAILED && <p className="alert alert--error">{error}</p>}
      <div>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={onExport}>
          Export MP4
        </button>
      </div>
    </div>
  )
}

function FailedView({ version, busy, actions }) {
  return (
    <div className="production-panel__view">
      <p className="alert alert--error">{version.error ?? FAILURE_FALLBACKS[version.status]}</p>
      <div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy}
          onClick={() => actions.retry(version.version)}
        >
          Retry
        </button>
      </div>
    </div>
  )
}
