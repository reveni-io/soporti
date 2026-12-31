import { useState } from 'react'
import GenerationView from './GenerationView/GenerationView.jsx'
import LivePreview from './LivePreview/LivePreview.jsx'
import VariantModal from './VariantModal/VariantModal.jsx'
import SegmentedControl from '../../../common/SegmentedControl/SegmentedControl.jsx'
import Icon from '../../../common/Icon/Icon.jsx'
import { useVideoDownload } from '../hooks/useVideoDownload/useVideoDownload.js'
import { getVersionSubtitles } from '../../../services/services.js'
import { VERSION_STATUSES, estimateQueueMinutes, subtitlesFileName } from '../version-state.js'
import { listSentInstants } from '../instants.js'
import './ProductionPanel.css'

const ICON_SIZE = 16

const FAILURE_FALLBACKS = {
  [VERSION_STATUSES.FAILED]: 'This version failed.',
  [VERSION_STATUSES.CANCELLED]: 'This version was cancelled.',
}

const VIEWS = {
  [VERSION_STATUSES.QUEUED]: QueuedView,
  [VERSION_STATUSES.RUNNING]: GenerationView,
  [VERSION_STATUSES.READY]: VideoView,
  [VERSION_STATUSES.FAILED]: FailedView,
  [VERSION_STATUSES.CANCELLED]: FailedView,
}

export default function ProductionPanel({ video, version, onSelectVersion, token, onLogout, busy, actions, comments }) {
  const { versions } = video

  if (!version) return <p className="production-panel__note">Preparing the first version…</p>

  const View = VIEWS[version.status]
  const hasPicker = versions.length > 1
  const isReady = version.status === VERSION_STATUSES.READY

  return (
    <div className="production-panel">
      {(hasPicker || isReady) && (
        <div className="production-panel__toolbar">
          {hasPicker && <VersionPicker versions={versions} selected={version.version} onSelect={onSelectVersion} />}
          {isReady && <VariantControl busy={busy} actions={actions} />}
        </div>
      )}

      <View
        key={version.version}
        video={video}
        version={version}
        isLatest={version === versions[0]}
        token={token}
        onLogout={onLogout}
        busy={busy}
        actions={actions}
        comments={comments}
      />
    </div>
  )
}

function VersionPicker({ versions, selected, onSelect }) {
  const options = [...versions].reverse().map(({ version }) => ({ value: version, label: `Version ${version}` }))

  return <SegmentedControl label="Version" options={options} value={selected} onChange={onSelect} />
}

function VariantControl({ busy, actions }) {
  const [isCreating, setIsCreating] = useState(false)

  return (
    <>
      <button
        type="button"
        className="btn btn--secondary production-panel__variant"
        disabled={busy}
        onClick={() => setIsCreating(true)}
      >
        Make a variant
      </button>
      {isCreating && (
        <VariantModal
          busy={busy}
          error={actions.error}
          onClose={() => setIsCreating(false)}
          onSubmit={actions.createVariant}
        />
      )}
    </>
  )
}

function QueuedView({ video, isLatest }) {
  if (!isLatest) {
    return (
      <p className="production-panel__lead">This version is queued: it starts once the videos ahead of it are done.</p>
    )
  }

  return (
    <p className="production-panel__lead">
      Another video is being generated. Yours starts in about {estimateQueueMinutes(video.queuePosition)} min.
    </p>
  )
}

function VideoView({ video, version, token, onLogout, comments }) {
  const { status, error } = version.export

  return (
    <div className="production-panel__view">
      <LivePreview
        token={token}
        videoId={video.id}
        version={version.version}
        format={video.brief.format}
        durationMs={version.durationMs}
        scenes={version.scenes}
        sentInstants={listSentInstants(video.messages, version.version)}
        comments={comments}
        onLogout={onLogout}
      />
      {version.hasSubtitles && <SubtitlesDownload video={video} version={version} token={token} onLogout={onLogout} />}
      {status === VERSION_STATUSES.FAILED && <p className="alert alert--error">The last MP4 export failed: {error}</p>}
    </div>
  )
}

function SubtitlesDownload({ video, version, token, onLogout }) {
  const { download, downloading, error } = useVideoDownload({
    token,
    videoId: video.id,
    onLogout,
    load: getVersionSubtitles,
  })

  function handleDownload() {
    download(version.version, subtitlesFileName(video.title, version.version))
  }

  return (
    <div className="production-panel__files">
      <button type="button" className="btn btn--secondary btn--sm" disabled={downloading} onClick={handleDownload}>
        <Icon name="download" size={ICON_SIZE} />
        Subtitles (.srt)
      </button>
      {error && <span className="production-panel__file-error">{error}</span>}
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
