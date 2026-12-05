import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import StoryProgress from '../StoryProgress/StoryProgress.jsx'
import IntroCard from '../IntroCard/IntroCard.jsx'
import HookCard from '../HookCard/HookCard.jsx'
import GrowthCard from '../GrowthCard/GrowthCard.jsx'
import ChannelsCard from '../ChannelsCard/ChannelsCard.jsx'
import ReviewsCard from '../ReviewsCard/ReviewsCard.jsx'
import DiagnoseCard from '../DiagnoseCard/DiagnoseCard.jsx'
import ZendeskCard from '../ZendeskCard/ZendeskCard.jsx'
import RushHourCard from '../RushHourCard/RushHourCard.jsx'
import YourYearCard from '../YourYearCard/YourYearCard.jsx'
import AwardsCard from '../AwardsCard/AwardsCard.jsx'
import ClosingCard from '../ClosingCard/ClosingCard.jsx'
import { useStoryPlayer } from '../hooks/useStoryPlayer/useStoryPlayer.js'
import { useStoryKeys } from '../hooks/useStoryKeys/useStoryKeys.js'
import { useWrappedMusic } from '../hooks/useWrappedMusic/useWrappedMusic.js'
import { useWrappedPromo } from '../../../hooks/useWrappedPromo/useWrappedPromo.js'
import { ROUTES } from '../../../router/constants.js'
import { formatPeriod } from '../wrapped-format.js'
import './WrappedPlayer.css'

const CONTROL_ICON_SIZE = 18
const ARROW_ICON_SIZE = 22
const COUNTER_DIGITS = 2
const DARK_TONES = new Set(['night', 'deep'])

const CARDS = [
  { id: 'intro', Card: IntroCard, tone: 'night', durationMs: 6000 },
  { id: 'hook', Card: HookCard, tone: 'bright', durationMs: 7500 },
  { id: 'growth', Card: GrowthCard, tone: 'night', durationMs: 8000 },
  { id: 'channels', Card: ChannelsCard, tone: 'cream', durationMs: 8000 },
  { id: 'reviews', Card: ReviewsCard, tone: 'orange', durationMs: 8500 },
  { id: 'diagnose', Card: DiagnoseCard, tone: 'night', durationMs: 8000 },
  { id: 'zendesk', Card: ZendeskCard, tone: 'mint', durationMs: 8000 },
  { id: 'rush-hour', Card: RushHourCard, tone: 'bright', durationMs: 8000 },
  { id: 'your-year', Card: YourYearCard, tone: 'night', durationMs: 9000 },
  { id: 'awards', Card: AwardsCard, tone: 'cream', durationMs: 9000 },
  { id: 'closing', Card: ClosingCard, tone: 'orange', durationMs: 8000 },
]

function padCount(value) {
  return String(value).padStart(COUNTER_DIGITS, '0')
}

function describeSlides({ index, previousIndex, cycle }) {
  const current = { key: cycle, index, isLeaving: false }
  if (previousIndex === null) return [current]

  return [{ key: cycle - 1, index: previousIndex, isLeaving: true }, current]
}

export default function WrappedPlayer({ wrapped }) {
  const navigate = useNavigate()
  const player = useStoryPlayer(CARDS.length)
  const music = useWrappedMusic()
  const { markSeen } = useWrappedPromo(wrapped.year)
  const current = CARDS[player.index]
  const isHeld = !player.isStarted || player.isPaused
  const isLight = !DARK_TONES.has(current.tone)

  useStoryKeys({
    onNext: player.isStarted ? player.next : undefined,
    onPrev: player.isStarted ? player.prev : undefined,
    onTogglePause: player.isStarted ? player.togglePaused : undefined,
    onClose: () => navigate(ROUTES.CHAT),
  })

  function handleStart() {
    music.start()
    player.start()
    markSeen()
  }

  function handleWipeEnd(event) {
    if (event.target !== event.currentTarget) return

    player.settle()
  }

  return (
    <div className={`wrapped-player ${isHeld ? 'wrapped-player--held' : ''}`}>
      <header className="wrapped-player__header">
        <h1 className="wrapped-player__title">Soporti Wrapped</h1>
        <span className="wrapped-player__counter">
          {padCount(player.index + 1)} / {padCount(CARDS.length)}
        </span>
      </header>

      <div className="wrapped-player__frame">
        <button
          type="button"
          className="wrapped-player__step wrapped-player__step--prev"
          aria-label="Previous card"
          onClick={player.prev}
          disabled={!player.isStarted || player.index === 0}
        >
          <Icon name="arrow-left" size={ARROW_ICON_SIZE} />
        </button>

        <div className={`wrapped-player__stage ${isLight ? 'wrapped-player__stage--light' : ''}`}>
          {describeSlides(player).map(slide => (
            <PlayerSlide
              key={slide.key}
              slide={slide}
              wrapped={wrapped}
              direction={player.direction}
              onReplay={player.restart}
              onWipeEnd={handleWipeEnd}
            />
          ))}

          <div className="wrapped-player__overlay">
            <StoryProgress
              count={CARDS.length}
              index={player.index}
              cycle={player.cycle}
              durationMs={current.durationMs}
              isRunning={player.isRunning}
              onComplete={player.next}
            />
            <div className="wrapped-player__controls">
              <button
                type="button"
                className="wrapped-player__control"
                aria-label={player.isPaused ? 'Play' : 'Pause'}
                onClick={player.togglePaused}
              >
                <Icon name={player.isPaused ? 'play' : 'pause'} size={CONTROL_ICON_SIZE} />
              </button>
              <button
                type="button"
                className="wrapped-player__control"
                aria-label={music.isMuted ? 'Turn the music on' : 'Mute the music'}
                aria-pressed={music.isMuted}
                onClick={music.toggleMuted}
              >
                <Icon name={music.isMuted ? 'volume-off' : 'volume'} size={CONTROL_ICON_SIZE} />
              </button>
              <Link className="wrapped-player__control" to={ROUTES.CHAT} aria-label="Close the Wrapped">
                <Icon name="close" size={CONTROL_ICON_SIZE} />
              </Link>
            </div>
          </div>

          {!player.isStarted && <StartGate wrapped={wrapped} onStart={handleStart} />}
        </div>

        <button
          type="button"
          className="wrapped-player__step wrapped-player__step--next"
          aria-label="Next card"
          onClick={player.next}
          disabled={!player.isStarted || player.isFinished}
        >
          <Icon name="arrow-right" size={ARROW_ICON_SIZE} />
        </button>
      </div>
    </div>
  )
}

function PlayerSlide({ slide, wrapped, direction, onReplay, onWipeEnd }) {
  const { Card, tone } = CARDS[slide.index]

  if (slide.isLeaving) {
    return (
      <div className="wrapped-player__slide wrapped-player__slide--leaving" aria-hidden="true" inert>
        <Card wrapped={wrapped} tone={tone} onReplay={onReplay} />
      </div>
    )
  }

  return (
    <div className={`wrapped-player__slide wrapped-player__slide--${direction}`} onAnimationEnd={onWipeEnd}>
      <Card wrapped={wrapped} tone={tone} onReplay={onReplay} />
    </div>
  )
}

function StartGate({ wrapped, onStart }) {
  return (
    <div className="wrapped-player__gate">
      <span className="wrapped-player__gate-glow" aria-hidden="true" />
      <p className="wrapped-player__gate-label">Soporti Wrapped · {wrapped.year}</p>
      <p className="wrapped-player__gate-title">
        Your {formatPeriod(wrapped.from, wrapped.to).toLowerCase()} with Soporti, in {CARDS.length} cards.
      </p>
      <button type="button" className="wrapped-player__play" onClick={onStart}>
        <Icon name="play" size={CONTROL_ICON_SIZE} />
        Play my Wrapped
      </button>
      <p className="wrapped-player__gate-note">It comes with music. You can mute it any time.</p>
    </div>
  )
}
