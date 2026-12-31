import { describe, it, expect } from 'vitest'
import { getSpeechProvider, isKnownSpeechProvider, listSpeechProviders } from './registry.js'

describe('speech provider registry', () => {
  it('lists OpenAI and Cartesia, OpenAI first', () => {
    expect(listSpeechProviders()).toEqual([
      { id: 'openai', label: 'OpenAI' },
      { id: 'cartesia', label: 'Cartesia' },
    ])
  })

  it('knows only the providers it lists', () => {
    expect(isKnownSpeechProvider('cartesia')).toBe(true)
    expect(isKnownSpeechProvider('openai')).toBe(true)
    expect(isKnownSpeechProvider('other')).toBe(false)
  })

  it('returns the provider with that id', () => {
    expect(getSpeechProvider('cartesia').id).toBe('cartesia')
  })

  it('falls back to OpenAI for an id it does not know', () => {
    expect(getSpeechProvider('unknown').id).toBe('openai')
  })

  it('falls back to OpenAI when no provider has been chosen', () => {
    expect(getSpeechProvider(null).id).toBe('openai')
  })
})
