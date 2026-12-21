import { Link, NavLink } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../../router/constants.js'
import './SidebarNav.css'

const NAV_ICON_SIZE = 16

function navLinkClassName({ isActive }) {
  return isActive ? 'sidebar-nav__item sidebar-nav__item--active' : 'sidebar-nav__item'
}

export default function SidebarNav({
  isVideoGenerating,
  hasUnreadBots = false,
  flowAsksWaiting = 0,
  wrappedYear = null,
  isWrappedNew = false,
  onOpenArtifacts,
  onNavigate,
}) {
  return (
    <nav className="sidebar-nav" aria-label="Workspace">
      <NavLink className={navLinkClassName} to={ROUTES.BOTS} onClick={onNavigate}>
        <Icon name="bot" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Bots
        {hasUnreadBots && <span className="sidebar-nav__live" role="img" aria-label="A bot has something new" />}
      </NavLink>
      <button type="button" className="sidebar-nav__item" onClick={onOpenArtifacts}>
        <Icon name="artifact" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Artifacts
      </button>
      <Link className="sidebar-nav__item" to={ROUTES.ANALYTICS}>
        <Icon name="chart" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Analytics
      </Link>
      <Link className="sidebar-nav__item" to={ROUTES.VIDEOS}>
        <Icon name="video" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Videos
        {isVideoGenerating && <span className="sidebar-nav__live" role="img" aria-label="A video is being generated" />}
      </Link>
      <NavLink className={navLinkClassName} to={ROUTES.SCHEDULES} onClick={onNavigate}>
        <Icon name="clock" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Scheduled queries
      </NavLink>
      <Link className="sidebar-nav__item" to={ROUTES.FLOWS}>
        <Icon name="subagents" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
        Flows
        {flowAsksWaiting > 0 && (
          <span className="sidebar-nav__badge sidebar-nav__count" aria-label={`${flowAsksWaiting} waiting for you`}>
            {flowAsksWaiting}
          </span>
        )}
      </Link>
      {wrappedYear !== null && (
        <Link className="sidebar-nav__item" to={ROUTES.WRAPPED}>
          <Icon name="spark" size={NAV_ICON_SIZE} className="sidebar-nav__icon" />
          Wrapped {wrappedYear}
          {isWrappedNew && <span className="sidebar-nav__badge">New</span>}
        </Link>
      )}
    </nav>
  )
}
