import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import ThemeToggle from '../../../common/ThemeToggle/ThemeToggle.jsx'
import { ROUTES } from '../../../router/constants.js'
import { sectionTrail } from '../navigation.js'
import { sectionHref } from '../section-href.js'
import './AdminTopbar.css'

const MENU_ICON_SIZE = 20
const BACK_ICON_SIZE = 16
const ROOT_CRUMB = 'Admin'

function trailOf(section, subpageLabel) {
  const trail = sectionTrail(section)

  if (!subpageLabel) return trail

  return [...trail, { label: section.label, href: sectionHref(section) }]
}

export default function AdminTopbar({ section, subpageLabel, onOpenMenu }) {
  const trail = trailOf(section, subpageLabel)

  return (
    <div className="admin-topbar">
      <button type="button" className="icon-btn admin-topbar__menu" aria-label="Open menu" onClick={onOpenMenu}>
        <Icon name="menu" size={MENU_ICON_SIZE} />
      </button>

      <nav className="admin-topbar__crumbs" aria-label="Breadcrumb">
        <ol className="admin-topbar__trail">
          <li className="admin-topbar__crumb admin-topbar__crumb--root">{ROOT_CRUMB}</li>
          {trail.map(crumb => (
            <li key={crumb.label} className="admin-topbar__crumb">
              <Crumb crumb={crumb} />
            </li>
          ))}
          <li className="admin-topbar__crumb admin-topbar__crumb--current" aria-current="page">
            {subpageLabel ?? section.label}
          </li>
        </ol>
      </nav>

      <div className="admin-topbar__actions">
        <a className="btn btn--secondary btn--sm admin-topbar__back" href={ROUTES.CHAT} aria-label="Go to chat">
          <Icon name="arrow-left" size={BACK_ICON_SIZE} />
          <span className="admin-topbar__back-label">Back to chat</span>
        </a>
        <ThemeToggle />
      </div>
    </div>
  )
}

function Crumb({ crumb }) {
  if (!crumb.href) return crumb.label

  return (
    <Link className="admin-topbar__crumb-link" to={crumb.href}>
      {crumb.label}
    </Link>
  )
}
