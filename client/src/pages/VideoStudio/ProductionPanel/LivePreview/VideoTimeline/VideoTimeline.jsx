import { formatTimecode } from '../../../format-timecode.js'
import { findScene, isSameInstant } from '../../../instants.js'
import './VideoTimeline.css'

export default function VideoTimeline({ duration, time, scenes, draftInstants, sentInstants, onSeek }) {
  const sent = sentInstants.filter(instant => !draftInstants.some(draft => isSameInstant(draft, instant)))
  const current = findScene(scenes, time)
  const hasPins = sent.length + draftInstants.length > 0

  if (!hasPins && scenes.length === 0) return null

  return (
    <div className="video-timeline">
      {hasPins && (
        <div className="video-timeline__pins" role="group" aria-label="Comments on the video">
          <Lane instants={sent} isDraft={false} duration={duration} onSeek={onSeek} />
          <Lane instants={draftInstants} isDraft={true} duration={duration} onSeek={onSeek} />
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
                aria-pressed={scene === current}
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

function Lane({ instants, isDraft, duration, onSeek }) {
  if (instants.length === 0) return null

  return (
    <div className="video-timeline__lane">
      {instants.map(instant => (
        <Pin
          key={`${instant.version}-${instant.second}`}
          second={instant.second}
          isDraft={isDraft}
          duration={duration}
          onSeek={onSeek}
        />
      ))}
    </div>
  )
}

function Pin({ second, isDraft, duration, onSeek }) {
  const clock = formatTimecode(second)
  const label = isDraft ? `Comment in this message at ${clock}` : `Sent comment at ${clock}`

  return (
    <button
      type="button"
      className={`video-timeline__pin${isDraft ? ' video-timeline__pin--draft' : ''}`}
      style={{ '--at': Math.min(second / duration, 1) }}
      aria-label={label}
      onClick={() => onSeek(second)}
    >
      {clock}
    </button>
  )
}
