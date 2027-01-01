import { ROUTES } from '../../router/constants.js'
import { DASHBOARD_SECTION, INTEGRATIONS_SECTION, SECTIONS, SECTION_GROUPS } from './sections.js'
import { sectionHref } from './section-href.js'

export function findSection(pathname) {
  const [path] = pathname.slice(ROUTES.ADMIN.length + 1).split('/')

  return SECTIONS.find(section => section.path === path) ?? DASHBOARD_SECTION
}

export function isSubpage(pathname) {
  const depth = pathname
    .slice(ROUTES.ADMIN.length + 1)
    .split('/')
    .filter(Boolean).length

  return depth > 1 && Boolean(findSection(pathname).subpage)
}

function isIntegration(section) {
  return Boolean(section.category)
}

export function isSectionActive(section, currentSection) {
  if (section === currentSection) return true

  return section === INTEGRATIONS_SECTION && isIntegration(currentSection)
}

export function sectionTrail(section) {
  if (isIntegration(section)) return [{ label: INTEGRATIONS_SECTION.label, href: sectionHref(INTEGRATIONS_SECTION) }]

  const group = SECTION_GROUPS.find(candidate => candidate.sections.includes(section))

  return group ? [{ label: group.label }] : []
}

export function searchSections(query) {
  const needle = query.trim().toLowerCase()

  return SECTIONS.filter(section => `${section.label} ${section.category ?? ''}`.toLowerCase().includes(needle))
}
