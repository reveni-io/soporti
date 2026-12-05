import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import StatTile from '../StatTile/StatTile.jsx'
import { formatNumber, formatWorkWeeks } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './HookCard.css'

const DECIMAL_PLACES = 1

export default function HookCard({ wrapped, tone }) {
  const { totals } = wrapped

  return (
    <WrappedCard tone={tone} label="The agent ran" className="hook-card" decor={<HookDecor />}>
      <p className="wrapped-card__hero hook-card__runs wrapped-pop" style={stepStyle(1)}>
        <RollingNumber value={totals.runs} step={1} />
      </p>
      <p className="hook-card__times wrapped-rise" style={stepStyle(3)}>
        times.
      </p>
      <p className="wrapped-card__lead hook-card__lead wrapped-rise" style={stepStyle(4)}>
        Across {formatNumber(totals.modelRequests)} requests to the model, for {totals.people} different people.
      </p>

      <div className="wrapped-card__bottom">
        <p className="wrapped-card__label wrapped-rise" style={stepStyle(6)}>
          That adds up to
        </p>
        <p className="hook-card__hours wrapped-rise" style={stepStyle(7)}>
          ≈<RollingNumber value={totals.agentHours} step={7} /> h
        </p>
        <p className="hook-card__weeks wrapped-rise" style={stepStyle(8)}>
          of agent work. {formatWorkWeeks(totals.agentHours)}.
        </p>
        <div className="wrapped-card__tiles">
          <StatTile
            value={
              <>
                <RollingNumber value={totals.medianRunSeconds} step={9} /> s
              </>
            }
            caption="median run"
            step={9}
          />
          <StatTile
            value={
              <>
                <RollingNumber value={totals.errorRatePercent} decimals={DECIMAL_PLACES} step={10} />%
              </>
            }
            caption="runs with an error"
            step={10}
          />
        </div>
      </div>
    </WrappedCard>
  )
}

function HookDecor() {
  return (
    <>
      <span className="hook-card__stripe" />
      <span className="hook-card__stripe hook-card__stripe--thin" />
    </>
  )
}
