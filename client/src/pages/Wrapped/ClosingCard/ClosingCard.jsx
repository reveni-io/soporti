import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import RisingTitle from '../RisingTitle/RisingTitle.jsx'
import { useWrappedShare } from '../hooks/useWrappedShare/useWrappedShare.js'
import { formatShortDay } from '../wrapped-format.js'
import { stepStyle } from '../wrapped-motion.js'
import { ROUTES } from '../../../router/constants.js'
import './ClosingCard.css'

const TITLE = 'And this is just the beginning.'
const CONFETTI_PIECES = 8
const SHARE_ICON_SIZE = 16

export default function ClosingCard({ wrapped, tone, onReplay }) {
  const { share, isCopied } = useWrappedShare()

  return (
    <WrappedCard
      tone={tone}
      label={`Soporti Wrapped · ${wrapped.year}`}
      className="closing-card"
      decor={<ClosingDecor />}
    >
      <RisingTitle text={TITLE} className="closing-card__title" />
      <p className="wrapped-card__lead closing-card__lead wrapped-rise" style={stepStyle(8)}>
        Thanks to the {wrapped.totals.people} people who asked, reviewed and kept pushing it further.
      </p>

      <div className="wrapped-card__bottom closing-card__actions wrapped-rise" style={stepStyle(10)}>
        <button type="button" className="closing-card__share" onClick={share}>
          <Icon name="share" size={SHARE_ICON_SIZE} />
          {isCopied ? 'Link copied' : 'Share Soporti Wrapped'}
        </button>
        <div className="closing-card__row">
          <button type="button" className="closing-card__ghost" onClick={onReplay}>
            Watch again
          </button>
          <Link className="closing-card__ghost" to={ROUTES.CHAT}>
            Ask Soporti
          </Link>
        </div>
        <p className="closing-card__source">
          Data: Soporti database · {formatShortDay(wrapped.from)} – {formatShortDay(wrapped.to)} {wrapped.year}
        </p>
      </div>
    </WrappedCard>
  )
}

function ClosingDecor() {
  return (
    <>
      <span className="closing-card__hill" />
      <span className="closing-card__ball" />
      {Array.from({ length: CONFETTI_PIECES }, (_, index) => (
        <span key={index} className="closing-card__confetti" style={{ '--confetti-index': index }} />
      ))}
    </>
  )
}
