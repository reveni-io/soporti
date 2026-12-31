import { useVideoPreview } from '../../hooks/useVideoPreview/useVideoPreview.js'
import { usePreviewPlayer } from '../../hooks/usePreviewPlayer/usePreviewPlayer.js'
import { useTimelineInstants } from '../../hooks/useTimelineInstants/useTimelineInstants.js'
import ScreenFrame from '../ScreenFrame/ScreenFrame.jsx'
import VideoTimeline from './VideoTimeline/VideoTimeline.jsx'
import Icon from '../../../../common/Icon/Icon.jsx'
import { formatTimecode } from '../../format-timecode.js'
import { findScene, toInstantSecond } from '../../instants.js'
import { MS_PER_SECOND } from '../../../../constants.js'
import './LivePreview.css'

const SANDBOX = 'allow-scripts'

function toSceneRef(scene) {
  return scene ? { id: scene.id, title: scene.title } : null
}

export default function LivePreview({
  token,
  videoId,
  version,
  format,
  durationMs,
  scenes,
  messages,
  comments,
  onLogout,
}) {
  const { html, error } = useVideoPreview({ token, videoId, version, onLogout })
  const player = usePreviewPlayer()
  const pins = useTimelineInstants({ messages, drafts: comments.instants, version })
  const second = toInstantSecond(player.time)

  function handleComment() {
    player.pause()
    comments.add({ version, second, scene: toSceneRef(findScene(scenes, second)) })
  }

  if (error) return <p className="alert alert--error">{error}</p>
  if (!html) {
    return (
      <ScreenFrame format={format}>
        <p className="live-preview__loading">Loading the live preview…</p>
      </ScreenFrame>
    )
  }

  return (
    <div className="live-preview">
      <ScreenFrame format={format}>
        <iframe ref={player.frameRef} title={`Live preview of version ${version}`} srcDoc={html} sandbox={SANDBOX} />
      </ScreenFrame>

      <div className="live-preview__bar">
        <button
          type="button"
          className="btn btn--secondary live-preview__comment"
          disabled={comments.isFull}
          onClick={handleComment}
        >
          <Icon name="plus" />
          Comment at {formatTimecode(second)}
        </button>
      </div>

      <VideoTimeline
        duration={durationMs / MS_PER_SECOND}
        time={player.time}
        scenes={scenes}
        draftInstants={pins.draft}
        sentInstants={pins.sent}
        onSeek={player.seek}
      />

      <p className="live-preview__hint">
        This is the live preview: click inside it to play with sound. You only need the MP4 to download or share it.
      </p>
    </div>
  )
}
