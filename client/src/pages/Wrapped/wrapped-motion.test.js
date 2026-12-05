import { describe, it, expect } from 'vitest'
import { stepStyle } from './wrapped-motion.js'

describe('stepStyle', () => {
  it('sets the entrance step a card element waits for', () => {
    expect(stepStyle(4)).toEqual({ '--wrapped-step': 4 })
  })
})
