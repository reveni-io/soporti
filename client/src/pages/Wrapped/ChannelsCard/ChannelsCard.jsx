import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import BarList from '../BarList/BarList.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import StatTile from '../StatTile/StatTile.jsx'
import { channelLabel } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './ChannelsCard.css'

const DECIMAL_PLACES = 1
const FIRST_BAR_STEP = 3

export default function ChannelsCard({ wrapped, tone }) {
  const items = wrapped.channels.map(channel => ({ label: channelLabel(channel.channel), value: channel.runs }))
  const tileStep = FIRST_BAR_STEP + items.length

  return (
    <WrappedCard tone={tone} label="Where you called it" className="channels-card">
      <h2 className="wrapped-card__title wrapped-rise" style={stepStyle(1)}>
        Everywhere you work.
      </h2>
      <p className="wrapped-card__note channels-card__lead wrapped-rise" style={stepStyle(2)}>
        Successful runs by channel. {items[0].label} came first.
      </p>

      <div className="channels-card__bars">
        <BarList items={items} label="Successful runs by channel" startStep={FIRST_BAR_STEP} />
      </div>

      <div className="wrapped-card__bottom">
        <div className="wrapped-card__tiles">
          <StatTile
            value={
              <>
                <RollingNumber value={wrapped.speed.prReviewSeconds} decimals={DECIMAL_PLACES} step={tileStep} /> s
              </>
            }
            caption="a PR review, the fastest job"
            step={tileStep}
          />
          <StatTile value={`≈${wrapped.speed.videoMinutes} min`} caption="to generate a video" step={tileStep + 1} />
        </div>
      </div>
    </WrappedCard>
  )
}
