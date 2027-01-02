import { describe, it, expect } from 'vitest'
import { capText, stripNullChars } from './text.js'

describe('capText', () => {
  it('keeps a text that fits and cuts a longer one at the limit', () => {
    expect(capText('Short', 10)).toBe('Short')
    expect(capText('abcdef', 4)).toBe('abcd')
  })

  it('never leaves half of a character at the cut', () => {
    const cut = capText(`${'a'.repeat(9)}😀b`, 10)

    expect(cut).toBe('a'.repeat(9))
    expect(JSON.stringify(cut)).not.toContain('\\ud83d')
  })

  it('keeps a whole character that ends right at the limit', () => {
    expect(capText(`${'a'.repeat(8)}😀b`, 10)).toBe(`${'a'.repeat(8)}😀`)
  })
})

describe('stripNullChars', () => {
  it('drops every null character and keeps the rest of the text', () => {
    expect(stripNullChars('a\u0000b\u0000c')).toBe('abc')
  })

  it('leaves a text without null characters as it is', () => {
    expect(stripNullChars('Where is my refund?')).toBe('Where is my refund?')
  })
})
