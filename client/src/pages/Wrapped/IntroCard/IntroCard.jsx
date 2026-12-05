import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RisingTitle from '../RisingTitle/RisingTitle.jsx'
import { formatLongDay, formatPeriod } from '../wrapped-format.js'
import './IntroCard.css'

const LEAD_STEP = 6

export default function IntroCard({ wrapped, tone }) {
  return (
    <WrappedCard tone={tone} label="Soporti Wrapped" className="intro-card" decor={<IntroDecor />}>
      <RisingTitle text={`${formatPeriod(wrapped.from, wrapped.to)} of answers.`} className="intro-card__title" />
      <p className="wrapped-card__lead intro-card__lead wrapped-rise" style={{ '--wrapped-step': LEAD_STEP }}>
        {formatLongDay(wrapped.from)} to {formatLongDay(wrapped.to)} {wrapped.year}. Let’s look at what we built
        together, and then at your part.
      </p>
    </WrappedCard>
  )
}

function IntroDecor() {
  return (
    <>
      <span className="intro-card__sun" />
      <svg className="intro-card__ring" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="42" pathLength="100" />
      </svg>
      <span className="intro-card__moon" />
    </>
  )
}
