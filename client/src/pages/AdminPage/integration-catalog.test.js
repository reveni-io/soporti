import { describe, it, expect } from 'vitest'
import { INTEGRATION_CATALOG, summarizeIntegrations } from './integration-catalog.js'

describe('summarizeIntegrations', () => {
  it('is unknown until the setup status loads', () => {
    expect(summarizeIntegrations(null)).toBeNull()
  })

  it('counts the configured integrations and keeps the missing ones in catalog order', () => {
    const configured = Object.fromEntries(INTEGRATION_CATALOG.map(integration => [integration.path, true]))

    const summary = summarizeIntegrations({ ...configured, llm: false, notion: false, aws: false })

    expect(summary.configured).toBe(13)
    expect(summary.total).toBe(15)
    expect(summary.missing.map(integration => integration.label)).toEqual(['Notion', 'AWS'])
  })
})
