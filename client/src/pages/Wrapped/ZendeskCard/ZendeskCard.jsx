import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import StatTile from '../StatTile/StatTile.jsx'
import { formatShortDay } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import './ZendeskCard.css'

const NOTE_LINES = [
  'zendesk-card__line--long',
  'zendesk-card__line--mid',
  'zendesk-card__line--wide',
  'zendesk-card__line--short',
]

export default function ZendeskCard({ wrapped, tone }) {
  const { zendesk } = wrapped

  return (
    <WrappedCard tone={tone} label="Support, behind the scenes" className="zendesk-card">
      <p className="wrapped-card__hero wrapped-pop" style={stepStyle(1)}>
        <RollingNumber value={zendesk.notes} step={1} />
      </p>
      <h2 className="zendesk-card__title wrapped-rise" style={stepStyle(2)}>
        internal notes left in Zendesk.
      </h2>
      <p className="wrapped-card__note zendesk-card__lead wrapped-rise" style={stepStyle(3)}>
        Each one a draft reply with the evidence behind it. A person always decides what reaches the customer.
      </p>

      <NoteStack />

      <div className="wrapped-card__bottom zendesk-card__tiles">
        <StatTile value={<RollingNumber value={zendesk.ticketReads} step={9} />} caption="ticket reads" step={9} />
        <StatTile
          value={
            <>
              ≈<RollingNumber value={zendesk.fromSchedulesPercent} step={10} />%
            </>
          }
          caption="written by schedules"
          step={10}
        />
        <StatTile
          value={<RollingNumber value={zendesk.peakWeek.notes} step={11} />}
          caption={`in the peak week (${formatShortDay(zendesk.peakWeek.week)})`}
          step={11}
        />
      </div>
    </WrappedCard>
  )
}

function NoteStack() {
  return (
    <div className="zendesk-card__stack" aria-hidden="true">
      <span className="zendesk-card__sheet zendesk-card__sheet--back" />
      <span className="zendesk-card__sheet zendesk-card__sheet--middle" />
      <div className="zendesk-card__sheet zendesk-card__sheet--front">
        <span className="zendesk-card__note-label">
          <span className="zendesk-card__dot" />
          Internal note · Soporti
        </span>
        {NOTE_LINES.map((line, index) => (
          <span key={line} className={`zendesk-card__line ${line} wrapped-grow-x`} style={stepStyle(6 + index)} />
        ))}
      </div>
    </div>
  )
}
