import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import StatTile from '../StatTile/StatTile.jsx'
import { formatLongMonth, formatMonth } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './DiagnoseCard.css'

const DECIMAL_PLACES = 1
const FIRST_COLUMN_STEP = 6

export default function DiagnoseCard({ wrapped, tone }) {
  const { diagnoses } = wrapped
  const busiest = Math.max(...diagnoses.monthly.map(month => month.tickets))
  const record = diagnoses.monthly.find(month => month.tickets === busiest)

  return (
    <WrappedCard tone={tone} label="Slack auto-diagnose" className="diagnose-card">
      <p className="wrapped-card__hero diagnose-card__tickets wrapped-pop" style={stepStyle(1)}>
        <RollingNumber value={diagnoses.tickets} step={1} />
        <span className="diagnose-card__unit">tickets</span>
      </p>
      <p className="wrapped-card__lead diagnose-card__lead wrapped-rise" style={stepStyle(2)}>
        diagnosed before anyone had to ask. About {diagnoses.perWorkingDay} every working day.
      </p>

      <div className="wrapped-card__tiles diagnose-card__tiles">
        <StatTile
          value={
            <>
              <RollingNumber value={diagnoses.medianSeconds} step={3} /> s
            </>
          }
          caption="median per diagnosis"
          step={3}
        />
        <StatTile
          value={
            <>
              ≈<RollingNumber value={diagnoses.agentHours} decimals={DECIMAL_PLACES} step={4} /> h
            </>
          }
          caption="of agent time in total"
          step={4}
        />
      </div>

      <div className="wrapped-card__bottom">
        <p className="wrapped-card__note diagnose-card__caption">Tickets diagnosed per month</p>
        <ol className="diagnose-card__months" aria-label="Tickets diagnosed per month">
          {diagnoses.monthly.map((month, index) => (
            <MonthColumn
              key={month.month}
              month={month}
              share={month.tickets / busiest}
              step={FIRST_COLUMN_STEP + index}
            />
          ))}
        </ol>
        <p className="wrapped-card__note">
          Pale bars are months we only saw part of. {formatLongMonth(record.month)} was the record.
        </p>
      </div>
    </WrappedCard>
  )
}

function MonthColumn({ month, share, step }) {
  return (
    <li className={month.partial ? 'diagnose-card__month diagnose-card__month--partial' : 'diagnose-card__month'}>
      <span className="diagnose-card__count">{month.tickets}</span>
      <span
        className="diagnose-card__bar wrapped-grow-y"
        style={{ ...stepStyle(step), '--column-share': share }}
        aria-hidden="true"
      />
      <span className="diagnose-card__name">{formatMonth(month.month)}</span>
    </li>
  )
}
