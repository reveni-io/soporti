import Icon from '../../../common/Icon/Icon.jsx'
import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import StatTile from '../StatTile/StatTile.jsx'
import { channelLabel, formatLongDay } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './YourYearCard.css'

const LABEL = 'Your year'
const PERSONA_ICON_SIZE = 26
const TOP_PERCENT_LIMIT = 50
const FIRST_TILE_STEP = 6

const PERSONAS = {
  data: {
    title: 'The Data Detective',
    description: 'You queried the database more than you searched the code.',
    icon: 'database',
  },
  code: { title: 'The Code Whisperer', description: 'You read the source before anyone else did.', icon: 'code' },
  tickets: {
    title: 'The Ticket Tamer',
    description: 'Zendesk tickets were your favourite thing to dig into.',
    icon: 'headset',
  },
  explorer: { title: 'The Explorer', description: 'A bit of everything, without a favourite tool.', icon: 'spark' },
}

function describeRank({ topPercent, people }) {
  if (topPercent <= TOP_PERCENT_LIMIT) return `Top ${topPercent}% of the ${people} people who used it`

  return `One of the ${people} people who used it`
}

function buildTiles(you) {
  const tiles = [
    { caption: 'database queries', value: you.databaseQueries },
    { caption: 'code searches', value: you.codeSearches },
    { caption: 'days active', value: you.activeDays },
  ]
  if (you.topChannel)
    tiles.push({ caption: `runs via ${channelLabel(you.topChannel.channel)}`, value: you.topChannel.runs })

  return tiles
}

export default function YourYearCard({ wrapped, tone }) {
  const { you } = wrapped

  if (you.runs === 0) {
    return (
      <WrappedCard
        tone={tone}
        label={LABEL}
        className="your-year-card"
        decor={<span className="your-year-card__sun" />}
      >
        <h2 className="wrapped-card__title your-year-card__empty wrapped-rise" style={stepStyle(1)}>
          Your year starts now.
        </h2>
        <p className="wrapped-card__lead wrapped-rise" style={stepStyle(2)}>
          You didn’t run Soporti between {formatLongDay(wrapped.from)} and {formatLongDay(wrapped.to)}. Ask it anything
          and you’ll be in the next one.
        </p>
      </WrappedCard>
    )
  }

  const persona = PERSONAS[you.persona] ?? PERSONAS.explorer

  return (
    <WrappedCard tone={tone} label={LABEL} className="your-year-card" decor={<span className="your-year-card__sun" />}>
      <span className="your-year-card__private wrapped-fade" style={stepStyle(1)}>
        Only you can see this card
      </span>
      <h2 className="your-year-card__intro wrapped-rise" style={stepStyle(2)}>
        You ran Soporti
      </h2>
      <p className="wrapped-card__hero your-year-card__runs wrapped-pop" style={stepStyle(3)}>
        <RollingNumber value={you.runs} step={3} />
      </p>
      <p className="your-year-card__times wrapped-rise" style={stepStyle(4)}>
        times.
      </p>
      <p className="your-year-card__rank wrapped-pop" style={stepStyle(5)}>
        {describeRank(you)}
      </p>

      <div className="wrapped-card__tiles your-year-card__tiles">
        {buildTiles(you).map((tile, index) => (
          <StatTile
            key={tile.caption}
            value={<RollingNumber value={tile.value} step={FIRST_TILE_STEP + index} />}
            caption={tile.caption}
            step={FIRST_TILE_STEP + index}
          />
        ))}
      </div>

      <div className="wrapped-card__bottom">
        <div className="your-year-card__persona" style={stepStyle(11)}>
          <span className="your-year-card__persona-icon">
            <Icon name={persona.icon} size={PERSONA_ICON_SIZE} />
          </span>
          <div>
            <span className="your-year-card__persona-label">Your type</span>
            <p className="your-year-card__persona-title">{persona.title}</p>
            <p className="your-year-card__persona-text">{persona.description}</p>
          </div>
        </div>
      </div>
    </WrappedCard>
  )
}
