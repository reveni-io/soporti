import { describe, it, expect } from 'vitest'
import { findSection, isSectionActive, isSubpage, searchSections, sectionTrail } from './navigation.js'
import { DASHBOARD_SECTION, INTEGRATIONS_SECTION } from './sections.js'

describe('findSection', () => {
  it('finds the section the path opens, ignoring anything after it', () => {
    expect(findSection('/admin/users').label).toBe('Users')
    expect(findSection('/admin/sentry').label).toBe('Sentry')
    expect(findSection('/admin/guards/legal').label).toBe('Guards')
  })

  it('falls back to the dashboard for the root and unknown paths', () => {
    expect(findSection('/admin')).toBe(DASHBOARD_SECTION)
    expect(findSection('/admin/nonexistent')).toBe(DASHBOARD_SECTION)
  })
})

describe('isSubpage', () => {
  it('tells a page inside a section that has them from the section itself', () => {
    expect(isSubpage('/admin/reviews/40')).toBe(true)
    expect(isSubpage('/admin/reviews')).toBe(false)
    expect(isSubpage('/admin/guards/legal')).toBe(false)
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
