import './StoryProgress.css'

export default function StoryProgress({ count, index, cycle, durationMs, isRunning, onComplete }) {
  const playState = isRunning ? 'running' : 'paused'

  return (
    <div
      className="story-progress"
      role="progressbar"
      aria-label="Wrapped progress"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={index + 1}
      aria-valuetext={`Card ${index + 1} of ${count}`}
    >
      {Array.from({ length: count }, (_, position) => (
        <span
          key={position}
          className={`story-progress__track ${position < index ? 'story-progress__track--done' : ''}`}
        >
          {position === index && (
            <span
              key={cycle}
              className="story-progress__fill"
              style={{ animationDuration: `${durationMs}ms`, animationPlayState: playState }}
              onAnimationEnd={onComplete}
            />
          )}
        </span>
      ))}
    </div>
  )
}
