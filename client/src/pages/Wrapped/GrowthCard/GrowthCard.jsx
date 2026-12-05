import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import { buildGrowthChart } from '../growth-chart.js'
import { formatLongDay, formatNumber, formatShortDay } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './GrowthCard.css'

const CHART = { width: 334, height: 300, inset: 10 }
const DOT_RADIUS = 4.5
const RECORD_RADIUS = 7
const FIRST_DOT_STEP = 4

function describeChart(points) {
  const weeks = points.map(point => `${formatNumber(point.runs)} in the week of ${formatShortDay(point.week)}`)

  return `Runs per week: ${weeks.join(', ')}`
}

function labelPosition(point) {
  return { left: `${point.left}%`, top: `${point.top}%` }
}

export default function GrowthCard({ wrapped, tone }) {
  const { points, line, area } = buildGrowthChart(wrapped.weeklyRuns, CHART)
  const first = points[0]
  const record = points.find(point => point.isRecord)
  const last = points.at(-1)

  return (
    <WrappedCard tone={tone} label="Runs per week" className="growth-card">
      <h2 className="wrapped-card__title wrapped-rise" style={stepStyle(1)}>
        It caught on.
      </h2>
      <p className="wrapped-card__lead wrapped-rise" style={stepStyle(2)}>
        From {formatNumber(first.runs)} runs in the first week to {formatNumber(last.runs)} in the last one.
      </p>

      <figure className="growth-card__chart">
        <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={describeChart(points)}>
          <path className="growth-card__area" d={area} />
          <polyline className="growth-card__line" points={line} pathLength="1" />
          <circle className="growth-card__pulse" cx={record.x} cy={record.y} r={RECORD_RADIUS} />
          {points.map((point, index) => (
            <circle
              key={point.week}
              className={point.isRecord ? 'growth-card__dot growth-card__dot--record' : 'growth-card__dot'}
              cx={point.x}
              cy={point.y}
              r={point.isRecord ? RECORD_RADIUS : DOT_RADIUS}
              style={stepStyle(FIRST_DOT_STEP + index)}
            />
          ))}
        </svg>
        <span className="growth-card__value growth-card__value--first wrapped-fade" style={labelPosition(first)}>
          {formatNumber(first.runs)}
        </span>
        <span className="growth-card__value growth-card__value--record wrapped-fade" style={labelPosition(record)}>
          {formatNumber(record.runs)} · record week
        </span>
        <span className="growth-card__value growth-card__value--last wrapped-fade" style={labelPosition(last)}>
          {formatNumber(last.runs)}
        </span>
      </figure>

      <div className="growth-card__axis wrapped-fade" style={stepStyle(4)}>
        <span>{formatShortDay(first.week)}</span>
        <span>{formatShortDay(last.week)}</span>
      </div>
      <p className="wrapped-card__note wrapped-rise" style={stepStyle(12)}>
        Between {wrapped.weeklyPeople.min} and {wrapped.weeklyPeople.max} different people used it every week since{' '}
        {formatLongDay(wrapped.weeklyPeople.since)}.
      </p>
      <p className="wrapped-card__note growth-card__footnote wrapped-rise" style={stepStyle(13)}>
        Dots are the weeks we have counts for; the line joins them.
      </p>
    </WrappedCard>
  )
}
