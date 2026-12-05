import { Link } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../../router/constants.js'
import './SidebarWrapped.css'

const PLAY_ICON_SIZE = 12

export default function SidebarWrapped({ year, onNavigate }) {
  return (
    <Link className="sidebar-wrapped" to={ROUTES.WRAPPED} onClick={onNavigate}>
      <span className="sidebar-wrapped__glow" aria-hidden="true" />
      <span className="sidebar-wrapped__label">New · Soporti Wrapped {year}</span>
      <span className="sidebar-wrapped__title">Your year with Soporti</span>
      <span className="sidebar-wrapped__text">The team’s year in numbers, then your part.</span>
      <span className="sidebar-wrapped__play">
        <Icon name="play" size={PLAY_ICON_SIZE} />
        Play
      </span>
    </Link>
  )
}
