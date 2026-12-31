import { formatTimecode } from '../../../format-timecode.js'
import './VideoTimeline.css'

export default function VideoTimeline({ scenes, timeline, onSeek }) {
  if (!timeline.hasPins && scenes.length === 0) return null

  return (
    <div className="video-timeline">
      {timeline.hasPins && (
        <div className="video-timeline__pins" role="group" aria-label="Comments on the video">
          <Lane instants={timeline.sent} isDraft={false} onSeek={onSeek} />
          <Lane instants={timeline.draft} isDraft={true} onSeek={onSeek} />
        </div>
      )}

      {scenes.length > 0 && (
        <ol className="video-timeline__scenes" aria-label="Scenes">
          {scenes.map(scene => (
            <li
              key={`${scene.start}-${scene.title}`}
              className="video-timeline__scene"
              style={{ '--length': scene.end - scene.start }}
            >
              <button
                type="button"
                className="video-timeline__scene-button"
                aria-pressed={scene === timeline.currentScene}
                onClick={() => onSeek(scene.start)}
              >
                {scene.title}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Lane({ instants, isDraft, onSeek }) {
  if (instants.length === 0) return null

  return (
    <div className="video-timeline__lane">
      {instants.map(instant => (
        <Pin key={`${instant.version}-${instant.second}`} instant={instant} isDraft={isDraft} onSeek={onSeek} />
      ))}
    </div>
  )
}

function Pin({ instant, isDraft, onSeek }) {
  const clock = formatTimecode(instant.second)
  const label = isDraft ? `Comment in this message at ${clock}` : `Sent comment at ${clock}`

  return (
    <button
      type="button"
      className={`video-timeline__pin${isDraft ? ' video-timeline__pin--draft' : ''}`}
      style={{ '--at': instant.at }}
      aria-label={label}
      onClick={() => onSeek(instant.second)}
    >
      {clock}
    </button>
  )
}
