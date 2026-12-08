import { describe, it, expect } from 'vitest'
import { readDemoSpeechLevel } from './demo-level.js'

describe('readDemoSpeechLevel', () => {
  it('rises and falls like speech, with pauses between phrases', () => {
    const levels = Array.from({ length: 600 }, (_, index) => readDemoSpeechLevel(index * 20))

    expect(Math.max(...levels)).toBeGreaterThan(0.6)
    expect(Math.max(...levels)).toBeLessThanOrEqual(1)
    expect(levels.filter(level => level === 0).length).toBeGreaterThan(100)
  })

  it('reads the current time when none is given', () => {
    const level = readDemoSpeechLevel()

    expect(level).toBeGreaterThanOrEqual(0)
    expect(level).toBeLessThanOrEqual(1)
  })
})
