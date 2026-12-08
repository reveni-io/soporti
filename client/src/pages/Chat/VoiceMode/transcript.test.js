import { describe, it, expect } from 'vitest'
import { pendingUtterance } from './transcript.js'

describe('pendingUtterance', () => {
  it('shows the person is being heard and then transcribed', () => {
    expect(pendingUtterance({ phase: 'listening', isHearingSpeech: true })).toBe('Listening')
    expect(pendingUtterance({ phase: 'transcribing' })).toBe('Transcribing')
  })

  it('shows nothing while it waits for the person or answers', () => {
    expect(pendingUtterance({ phase: 'listening', isHearingSpeech: false })).toBeNull()
    expect(pendingUtterance({ phase: 'thinking' })).toBeNull()
    expect(pendingUtterance({ phase: 'speaking' })).toBeNull()
  })
})
