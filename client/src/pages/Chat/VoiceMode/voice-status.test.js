import { describe, it, expect } from 'vitest'
import { BUSY_PHASES, describeStatus } from './voice-status.js'

describe('describeStatus', () => {
  it('names each phase of the call', () => {
    expect(describeStatus({ phase: 'idle' })).toBe('Tap the microphone to start')
    expect(describeStatus({ phase: 'speaking' })).toBe('Speaking')
    expect(describeStatus({ phase: 'paused' })).toBe('Microphone muted')
  })

  it('names the tool it is waiting for and encourages the person while it hears them', () => {
    expect(describeStatus({ phase: 'thinking', activity: 'Searching code' })).toBe('Searching code')
    expect(describeStatus({ phase: 'thinking', activity: null })).toBe('Thinking')
    expect(describeStatus({ phase: 'listening', isHearingSpeech: true })).toBe('Go on, I am listening')
  })
})

describe('BUSY_PHASES', () => {
  it('covers the phases where it is working on an answer', () => {
    expect([...BUSY_PHASES]).toEqual(['starting', 'transcribing', 'thinking'])
  })
})
