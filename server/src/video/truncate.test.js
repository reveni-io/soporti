import { describe, it, expect } from 'vitest'
import { truncateText } from './truncate.js'

describe('truncateText', () => {
  it('keeps a text that fits', () => {
    expect(truncateText('Repeat an order', 20)).toBe('Repeat an order')
  })

  it('cuts a longer text to the limit and marks the cut', () => {
    expect(truncateText('Repeat an order from the account', 16)).toBe('Repeat an order…')
  })
})
