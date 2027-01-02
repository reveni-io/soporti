import { describe, it, expect } from 'vitest'
import { generatePath } from 'react-router-dom'
import { ROUTES } from '../../router/constants.js'
import { findSection, findSubpage, isSectionActive, searchSections, sectionTrail } from './navigation.js'
import { DASHBOARD_SECTION, INTEGRATIONS_SECTION } from './sections.js'

const REVIEW_PAGE_PATH = generatePath(ROUTES.ADMIN_REVIEW, { reviewId: '40' })
const PULL_REQUEST_PAGE_PATH = generatePath(ROUTES.ADMIN_PULL_REQUEST, {
  owner: 'acme',
  repo: 'shop',
  prNumber: '1284',
})
const GUARD_PAGE_PATH = `${ROUTES.ADMIN_GUARDS}/legal`

describe('findSection', () => {
  it('finds the section the path opens, ignoring anything after it', () => {
    expect(findSection('/admin/users').label).toBe('Users')
    expect(findSection('/admin/sentry').label).toBe('Sentry')
    expect(findSection(GUARD_PAGE_PATH).label).toBe('Guards')
  })

  it('falls back to the dashboard for the root and unknown paths', () => {
    expect(findSection('/admin')).toBe(DASHBOARD_SECTION)
    expect(findSection('/admin/nonexistent')).toBe(DASHBOARD_SECTION)
  })
})

describe('findSubpage', () => {
  it('finds the page inside a section that the path opens, and none for the section itself', () => {
    expect(findSubpage(REVIEW_PAGE_PATH).label).toBe('Review')
    expect(findSubpage(PULL_REQUEST_PAGE_PATH).label).toBe('Pull request')
    expect(findSubpage(ROUTES.ADMIN_REVIEWS)).toBeNull()
    expect(findSubpage(`${PULL_REQUEST_PAGE_PATH}/files`)).toBeNull()
    expect(findSubpage(GUARD_PAGE_PATH)).toBeNull()
  })
})

describe('isSectionActive', () => {
  it('marks the open section and the integrations entry while an integration is open', () => {
    const sentry = findSection('/admin/sentry')
    const users = findSection('/admin/users')

    expect(isSectionActive(users, users)).toBe(true)
    expect(isSectionActive(INTEGRATIONS_SECTION, sentry)).toBe(true)
    expect(isSectionActive(INTEGRATIONS_SECTION, users)).toBe(false)
    expect(isSectionActive(DASHBOARD_SECTION, sentry)).toBe(false)
  })
})

describe('sectionTrail', () => {
  it('leads an integration back to the catalog and a grouped section to its group', () => {
    expect(sectionTrail(findSection('/admin/sentry'))).toEqual([{ label: 'Integrations', href: '/admin/integrations' }])
    expect(sectionTrail(findSection('/admin/llm'))).toEqual([{ label: 'Assistant' }])
    expect(sectionTrail(DASHBOARD_SECTION)).toEqual([])
    expect(sectionTrail(INTEGRATIONS_SECTION)).toEqual([])
  })
})

describe('searchSections', () => {
  it('matches labels and integration categories regardless of case', () => {
    expect(searchSections('GIT').map(section => section.label)).toEqual(['GitHub'])
    expect(searchSections('docs').map(section => section.label)).toEqual(['Google Drive', 'Notion'])
    expect(searchSections('nothing like this')).toEqual([])
  })
})
