import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import SharedElement from '../../../common/SharedElement/SharedElement.jsx'
import AdminNavIcon from '../AdminNavIcon/AdminNavIcon.jsx'
import { useAdminNav } from '../hooks/useAdminNav/useAdminNav.js'
import { summarizeIntegrations } from '../integration-catalog.js'
import { isSectionActive } from '../navigation.js'
import { sectionHref } from '../section-href.js'
import { DASHBOARD_SECTION, INTEGRATIONS_SECTION, REVIEWS_SECTION, SECTION_GROUPS } from '../sections.js'
import './AdminSidebar.css'

const NAV_INDICATOR_TRANSITION_NAME = 'admin-nav-indicator'
const SEARCH_ICON_SIZE = 15
const CHEVRON_SIZE = 14
const FOOTER_ICON_SIZE = 16
const LOGOUT_LABEL = 'Log out'
const ROLE_LABEL = 'Admin'

export default function AdminSidebar({
  user,
  currentSection,
  setupStatus,
  attentionCount,
  isOpen,
  onNavigate,
  onLogout,
}) {
  const { query, setQuery, clearQuery, results, searchRef, isGroupOpen, toggleGroup } = useAdminNav()

  function handleSearchKeyDown(event) {
    if (event.key === 'Escape') clearQuery()
  }

  function handleNavigate() {
    clearQuery()
    onNavigate()
  }

  return (
    <aside className={`admin-sidebar${isOpen ? ' admin-sidebar--open' : ''}`}>
      <div className="admin-sidebar__brand">
        <span className="admin-sidebar__logo" aria-hidden="true">
          <span className="admin-sidebar__mark" />
        </span>
        <span className="admin-sidebar__brand-text">
          <span className="admin-sidebar__title">Soporti</span>
          <span className="admin-sidebar__subtitle">Administration</span>
        </span>
      </div>

      <label className="admin-sidebar__search">
        <Icon name="search" size={SEARCH_ICON_SIZE} />
        <input
          ref={searchRef}
          type="search"
          className="admin-sidebar__search-input"
          placeholder="Search settings"
          aria-label="Search settings"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={handleSearchKeyDown}
        />
        <kbd className="admin-sidebar__kbd">⌘K</kbd>
      </label>

      <nav className="admin-sidebar__nav" aria-label="Admin sections">
        <SidebarNavContent
          results={results}
          currentSection={currentSection}
          setupStatus={setupStatus}
          attentionCount={attentionCount}
          isGroupOpen={isGroupOpen}
          onToggleGroup={toggleGroup}
          onNavigate={handleNavigate}
        />
      </nav>

      <SidebarAccount user={user} onLogout={onLogout} />
    </aside>
  )
}

function SidebarNavContent({
  results,
  currentSection,
  setupStatus,
  attentionCount,
  isGroupOpen,
  onToggleGroup,
  onNavigate,
}) {
  if (results?.length === 0) return <p className="admin-sidebar__empty">No settings match.</p>

  if (results) {
    return (
      <ul className="admin-sidebar__list">
        {results.map(section => (
          <li key={section.path}>
            <SidebarLink section={section} currentSection={currentSection} onNavigate={onNavigate}>
              {section.category && <span className="admin-sidebar__meta">{section.category}</span>}
            </SidebarLink>
          </li>
        ))}
      </ul>
    )
  }

  const summary = summarizeIntegrations(setupStatus)

  return (
    <>
      <ul className="admin-sidebar__list">
        <li>
          <SidebarLink section={DASHBOARD_SECTION} currentSection={currentSection} onNavigate={onNavigate} />
        </li>
        <li>
          <SidebarLink section={REVIEWS_SECTION} currentSection={currentSection} onNavigate={onNavigate}>
            {attentionCount > 0 && <AttentionCount count={attentionCount} />}
          </SidebarLink>
        </li>
        <li>
          <SidebarLink section={INTEGRATIONS_SECTION} currentSection={currentSection} onNavigate={onNavigate}>
            {summary && <span className="admin-sidebar__meta">{`${summary.configured}/${summary.total}`}</span>}
          </SidebarLink>
        </li>
      </ul>
      {SECTION_GROUPS.map(group => (
        <SidebarGroup
          key={group.id}
          group={group}
          isOpen={isGroupOpen(group.id)}
          onToggle={() => onToggleGroup(group.id)}
          currentSection={currentSection}
          onNavigate={onNavigate}
        />
      ))}
    </>
  )
}

function AttentionCount({ count }) {
  const text = count === 1 ? '1 pull request needs attention' : `${count} pull requests need attention`

  return (
    <span className="admin-sidebar__meta admin-sidebar__meta--alert">
      <span aria-hidden="true">{count}</span>
      <span className="admin-sidebar__meta-text">{text}</span>
    </span>
  )
}

function SidebarGroup({ group, isOpen, onToggle, currentSection, onNavigate }) {
  const listId = `admin-sidebar-group-${group.id}`

  return (
    <div className="admin-sidebar__group">
      <button
        type="button"
        className="admin-sidebar__group-toggle"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={onToggle}
      >
        {group.label}
        <Icon name="chevron-down" size={CHEVRON_SIZE} className="admin-sidebar__chevron" />
      </button>
      <ul id={listId} className="admin-sidebar__list" hidden={!isOpen}>
        {group.sections.map(section => (
          <li key={section.path}>
            <SidebarLink section={section} currentSection={currentSection} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function SidebarLink({ section, currentSection, onNavigate, children }) {
  const isActive = isSectionActive(section, currentSection)

  return (
    <Link
      to={sectionHref(section)}
      className={`admin-sidebar__link${isActive ? ' admin-sidebar__link--active' : ''}`}
      aria-current={section === currentSection ? 'page' : undefined}
      onClick={onNavigate}
    >
      {isActive && (
        <SharedElement name={NAV_INDICATOR_TRANSITION_NAME}>
          <span className="admin-sidebar__indicator" aria-hidden="true" />
        </SharedElement>
      )}
      <span className="admin-sidebar__icon">
        <AdminNavIcon id={section.icon} />
      </span>
      <span className="admin-sidebar__label">{section.label}</span> {children}
    </Link>
  )
}

function SidebarAccount({ user, onLogout }) {
  const displayName = user.name || user.email

  return (
    <div className="admin-sidebar__account">
      <span className="admin-sidebar__avatar" aria-hidden="true">
        {displayName.charAt(0).toUpperCase()}
      </span>
      <span className="admin-sidebar__identity">
        <span className="admin-sidebar__name">{displayName}</span>
        <span className="admin-sidebar__role">{user.name ? user.email : ROLE_LABEL}</span>
      </span>
      <button
        type="button"
        className="icon-btn icon-btn--inverse"
        onClick={onLogout}
        aria-label={LOGOUT_LABEL}
        title={LOGOUT_LABEL}
      >
        <Icon name="log-out" size={FOOTER_ICON_SIZE} />
      </button>
    </div>
  )
}
