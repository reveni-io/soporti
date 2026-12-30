import { describe, it, expect } from 'vitest'
import { getSpeechProvider } from './registry.js'

describe('getSpeechProvider', () => {
  it('returns the provider with that id', () => {
    expect(getSpeechProvider('openai').id).toBe('openai')
  })

  it('falls back to OpenAI for an id it does not know', () => {
    expect(getSpeechProvider('unknown').id).toBe('openai')
  })

  it('falls back to OpenAI when no provider has been chosen', () => {
    expect(getSpeechProvider(undefined).id).toBe('openai')
  })
})
