import { useCallback, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ScreenTransition from '../../../common/ScreenTransition/ScreenTransition.jsx'
import { useAuthedResource } from '../../../hooks/useAuthedResource/useAuthedResource.js'
import { useEscapeKey } from '../../../hooks/useEscapeKey/useEscapeKey.js'
import { ROUTES } from '../../../router/constants.js'
import { getAdminSetupStatus } from '../../../services/services.js'
import AdminNavIcon from '../AdminNavIcon/AdminNavIcon.jsx'
import AdminSidebar from '../AdminSidebar/AdminSidebar.jsx'
import AdminTopbar from '../AdminTopbar/AdminTopbar.jsx'
import SetupBadge from '../SetupBadge/SetupBadge.jsx'
import { useAttentionCount } from '../hooks/useAttentionCount/useAttentionCount.js'
import { findSection, findSubpage } from '../navigation.js'
import { sectionHref } from '../section-href.js'
import { DASHBOARD_SECTION, SECTIONS } from '../sections.js'
import './AdminLayout.css'

const HEADER_ICON_SIZE = 24
const SUBPAGES = SECTIONS.flatMap(entry => entry.subpages ?? [])

export default function AdminLayout({ token, user, onLogout }) {
  const location = useLocation()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const section = findSection(location.pathname)
  const [subpageLabel, setSubpageLabel] = useState(null)
  const subpage = findSubpage(location.pathname)
  const setupStatus = useAuthedResource(getAdminSetupStatus, {
    key: 'status',
    token,
    initialValue: null,
    reloadKey: section.path,
  })
  const attention = useAttentionCount({ token, onLogout, reloadKey: section.path })

  const closeMenu = useCallback(() => setIsMenuOpen(false), [])

  useEscapeKey(closeMenu)

  return (
    <div className="admin admin-layout">
      <AdminSidebar
        user={user}
        currentSection={section}
        setupStatus={setupStatus}
        attentionCount={attention.count}
        isOpen={isMenuOpen}
        onNavigate={closeMenu}
        onLogout={onLogout}
      />
      {isMenuOpen && (
        <button type="button" className="admin-layout__scrim" aria-label="Close menu" onClick={closeMenu} />
      )}

      <div className="admin-layout__main">
        <AdminTopbar
          section={section}
          subpageLabel={subpage ? (subpageLabel ?? subpage.label) : null}
          onOpenMenu={() => setIsMenuOpen(true)}
        />

        <main className="admin-layout__content">
          <ScreenTransition key={location.pathname}>
            <div className="admin-layout__page">
              {!subpage && <PageHeader section={section} setupStatus={setupStatus} />}
              <Routes>
                {SECTIONS.map(entry => (
                  <Route
                    key={entry.path}
                    path={entry.path}
                    element={
                      <entry.Component
                        token={token}
                        onLogout={onLogout}
                        setupStatus={setupStatus}
                        onAttentionCount={attention.report}
                      />
                    }
                  />
                ))}
                {SUBPAGES.map(entry => (
                  <Route
                    key={entry.route}
                    path={entry.route.slice(ROUTES.ADMIN.length + 1)}
                    element={<entry.Component token={token} onLogout={onLogout} onLabel={setSubpageLabel} />}
                  />
                ))}
                <Route path="jev" element={<Navigate to={ROUTES.ADMIN_GUARDS} replace />} />
                <Route path="legal" element={<Navigate to={ROUTES.ADMIN_GUARDS} replace />} />
                <Route path="*" element={<Navigate to={sectionHref(DASHBOARD_SECTION)} replace />} />
              </Routes>
            </div>
          </ScreenTransition>
        </main>
      </div>
    </div>
  )
}

function PageHeader({ section, setupStatus }) {
  const configured = setupStatus?.[section.path]

  return (
    <header className="admin-layout__header">
      {section.category && (
        <span className="admin-layout__header-icon" aria-hidden="true">
          <AdminNavIcon id={section.icon} size={HEADER_ICON_SIZE} />
        </span>
      )}
      <div className="admin-layout__heading">
        <h1 className="admin-layout__title">{section.label}</h1>
        {section.description && <p className="admin-layout__description">{section.description}</p>}
      </div>
      {configured !== undefined && <SetupBadge configured={configured} />}
    </header>
  )
}
