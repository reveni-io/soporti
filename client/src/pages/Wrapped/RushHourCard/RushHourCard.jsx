import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import { formatHour, formatNumber, timeZoneCity } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './RushHourCard.css'

const DEGREES_PER_HOUR = 30
const FIRST_ROW_STEP = 4

export default function RushHourCard({ wrapped, tone }) {
  const { rushHour } = wrapped
  const [firstPeak, secondPeak] = rushHour.peakHours
  const rows = [
    {
      label: `Busiest day: ${rushHour.busiestDay.day}`,
      value: <RollingNumber value={rushHour.busiestDay.runs} step={FIRST_ROW_STEP} />,
    },
    {
      label: `Peak hours: ${formatHour(firstPeak)} and ${formatHour(secondPeak)}, each`,
      value: <RollingNumber value={rushHour.peakHourRuns} step={FIRST_ROW_STEP + 1} />,
    },
    {
      label: `Every hour from ${formatHour(rushHour.workingHours.from)} to ${formatHour(rushHour.workingHours.to)}`,
      value: `${formatNumber(rushHour.workingHours.minRuns)}+`,
    },
    {
      label: 'Saturday and Sunday',
      value: `${formatNumber(rushHour.weekend.saturday)} · ${formatNumber(rushHour.weekend.sunday)}`,
    },
  ]

  return (
    <WrappedCard tone={tone} label="Rush hour" className="rush-hour-card" decor={<Clock hour={firstPeak} />}>
      <h2 className="wrapped-card__title rush-hour-card__title wrapped-rise" style={stepStyle(1)}>
        {rushHour.busiestDay.day}, around {firstPeak}.
      </h2>
      <p className="wrapped-card__lead wrapped-rise" style={stepStyle(2)}>
        When the team asks the most. {timeZoneCity(wrapped.timeZone)} time.
      </p>

      <div className="wrapped-card__bottom rush-hour-card__rows">
        {rows.map((row, index) => (
          <div key={row.label} className="rush-hour-card__row wrapped-rise" style={stepStyle(FIRST_ROW_STEP + index)}>
            <span>{row.label}</span>
            <span className="rush-hour-card__value">{row.value}</span>
          </div>
        ))}
        <div className="rush-hour-card__night wrapped-rise" style={stepStyle(FIRST_ROW_STEP + rows.length)}>
          <span className="rush-hour-card__night-label">
            <span className="rush-hour-card__moon" aria-hidden="true" />
            While you sleep
          </span>
          <p className="rush-hour-card__night-text">
            Through the night it keeps going: {rushHour.night.minRuns}–{rushHour.night.maxRuns} runs an hour.
          </p>
        </div>
      </div>
    </WrappedCard>
  )
}

function Clock({ hour }) {
  return (
    <span className="rush-hour-card__clock" style={{ '--clock-angle': `${hour * DEGREES_PER_HOUR}deg` }}>
      <span className="rush-hour-card__hand" />
    </span>
  )
}
