import Icon from '../../../../common/Icon/Icon.jsx'
import { useVideoDownload } from '../../hooks/useVideoDownload/useVideoDownload.js'
import { videoFileName } from '../../version-state.js'
import './ExportedActions.css'

const ICON_SIZE = 16

export default function ExportedActions({ video, version, token, onLogout, busy, onShare }) {
  const { download, downloading, error } = useVideoDownload({ token, videoId: video.id, onLogout })

  function handleDownload() {
    download(version.version, videoFileName(video.title, version.version))
  }

  return (
    <>
      {error && <span className="exported-actions__error">{error}</span>}
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => onShare(version.version)}>
        <Icon name="copy" size={ICON_SIZE} />
        Copy link
      </button>
      <button type="button" className="btn btn--primary" disabled={downloading} onClick={handleDownload}>
        <Icon name="download" size={ICON_SIZE} />
        Download MP4
      </button>
    </>
  )
}
