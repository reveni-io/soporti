import { Link } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../../router/constants.js'
import './WrappedBanner.css'

const PLAY_ICON_SIZE = 14

export default function WrappedBanner({ year, onDismiss }) {
  return (
    <section className="wrapped-banner" aria-label="Soporti Wrapped">
      <div className="wrapped-banner__text">
        <p className="wrapped-banner__label">Soporti Wrapped · {year}</p>
        <h2 className="wrapped-banner__title">The year in Soporti. Here’s your part.</h2>
        <p className="wrapped-banner__lead">
          The whole team’s year in numbers, then a few cards that only you can see: what you asked, where and when.
        </p>
        <div className="wrapped-banner__actions">
          <Link className="btn btn--primary" to={ROUTES.WRAPPED}>
            <Icon name="play" size={PLAY_ICON_SIZE} />
            Play my Wrapped
          </Link>
          <button type="button" className="btn btn--secondary wrapped-banner__later" onClick={onDismiss}>
            Later
          </button>
        </div>
      </div>
      <div className="wrapped-banner__deck" aria-hidden="true">
        <span className="wrapped-banner__card wrapped-banner__card--night" />
        <span className="wrapped-banner__card wrapped-banner__card--bright" />
        <span className="wrapped-banner__card wrapped-banner__card--orange" />
      </div>
    </section>
  )
}
