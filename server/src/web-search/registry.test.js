import { describe, it, expect } from 'vitest'
import { DEFAULT_PROVIDER, getProvider, isKnownProvider, listProviders } from './registry.js'

describe('web search registry', () => {
  it('lists Tavily and Firecrawl', () => {
    expect(listProviders()).toEqual([
      { id: 'tavily', label: 'Tavily' },
      { id: 'firecrawl', label: 'Firecrawl' },
    ])
  })

  it('defaults to Tavily', () => {
    expect(DEFAULT_PROVIDER).toBe('tavily')
    expect(getProvider(null).id).toBe('tavily')
    expect(getProvider('bing').id).toBe('tavily')
  })

  it('returns the provider asked for', () => {
    expect(getProvider('firecrawl').id).toBe('firecrawl')
  })

  it('knows only the registered providers', () => {
    expect(isKnownProvider('tavily')).toBe(true)
    expect(isKnownProvider('firecrawl')).toBe(true)
    expect(isKnownProvider('bing')).toBe(false)
    expect(isKnownProvider(null)).toBe(false)
  })

  it('gives every provider the three operations the tools need', () => {
    for (const { id } of listProviders()) {
      const provider = getProvider(id)

      expect(typeof provider.searchWeb, id).toBe('function')
      expect(typeof provider.extractPages, id).toBe('function')
      expect(typeof provider.crawlSite, id).toBe('function')
    }
  })
})
