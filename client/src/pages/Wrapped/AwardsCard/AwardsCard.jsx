import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import { formatNumber } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './AwardsCard.css'

const BADGE_DIGITS = 2
const FIRST_AWARD_STEP = 2

const AWARD_COPY = {
  most_runs: { title: 'Most runs', stat: value => `${formatNumber(value)} runs` },
  code_searches: { title: 'Code whisperer', stat: value => `${formatNumber(value)} code searches` },
  mcp_runs: { title: 'MCP power user', stat: value => `${formatNumber(value)} runs from the MCP` },
  active_days: { title: 'Most consistent', stat: value => `Active on ${formatNumber(value)} different days` },
  deepest_questions: { title: 'Deepest questions', stat: value => `${formatNumber(value)} s per run on average` },
  channels: { title: 'All-rounders', stat: value => `${formatNumber(value)} channels each` },
}

function describeWinners(winners) {
  if (winners.length === 1) return `User ${winners[0]}`

  return `Users ${winners.slice(0, -1).join(', ')} and ${winners.at(-1)}`
}

export default function AwardsCard({ wrapped, tone }) {
  const awards = wrapped.awards.filter(award => AWARD_COPY[award.award])

  return (
    <WrappedCard tone={tone} label="The awards" className="awards-card">
      <h2 className="wrapped-card__title wrapped-rise" style={stepStyle(1)}>
        Hall of fame.
      </h2>

      <ol className="awards-card__list">
        {awards.map((award, index) => (
          <AwardRow key={award.award} award={award} position={index + 1} step={FIRST_AWARD_STEP + index} />
        ))}
      </ol>

      <p className="wrapped-card__note awards-card__footnote">
        Names go in once each person says yes. Shared and automation accounts don’t compete.
      </p>
    </WrappedCard>
  )
}

function AwardRow({ award, position, step }) {
  const copy = AWARD_COPY[award.award]

  return (
    <li className="awards-card__award" style={stepStyle(step)}>
      <span className="awards-card__badge">{String(position).padStart(BADGE_DIGITS, '0')}</span>
      <div className="awards-card__text">
        <div className="awards-card__heading">
          <span className="awards-card__title">{copy.title}</span>
          <span className="awards-card__winner">{describeWinners(award.winners)}</span>
        </div>
        <span className="awards-card__stat">{copy.stat(award.value)}</span>
      </div>
    </li>
  )
}
