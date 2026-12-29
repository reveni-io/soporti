import { describe, it, expect } from 'vitest'
import { parseAvatarStyle } from './avatar-style.js'

describe('parseAvatarStyle', () => {
  it('returns null when no style is sent', () => {
    expect(parseAvatarStyle(undefined)).toEqual({ value: null })
    expect(parseAvatarStyle(null)).toEqual({ value: null })
  })

  it('keeps every known trait the user picked', () => {
    const input = { shape: 'bunny', color: 'ink', eyes: 'tall', finish: 'glass', mood: 'sleeping' }

    expect(parseAvatarStyle(input)).toEqual({ value: input })
  })

  it('accepts a partial style and drops unknown keys', () => {
    expect(parseAvatarStyle({ color: 'mint', hue: 195 })).toEqual({ value: { color: 'mint' } })
    expect(parseAvatarStyle({})).toEqual({ value: {} })
  })

  it.each([
    ['a string', 'cloud', 'The avatar style must be an object.'],
    ['an array', ['cloud'], 'The avatar style must be an object.'],
    [
      'an unknown shape',
      { shape: 'sun' },
      'The avatar shape must be one of: circle, squircle, pebble, pill, egg, drop, triangle, diamond, hexagon, star, flower, clover, heart, cloud, ghost, cat, bear, bunny.',
    ],
    [
      'an unknown color',
      { color: '#ff5a1f' },
      'The avatar color must be one of: cherry, rose, tangerine, peach, honey, lime, leaf, mint, teal, sky, cobalt, grape, lilac, bubblegum, milk, ink.',
    ],
    ['unknown eyes', { eyes: 'heart' }, 'The avatar eyes must be one of: pill, oval, dot, tall, block, big.'],
    [
      'an unknown finish',
      { finish: 'wood' },
      'The avatar finish must be one of: gloss, matte, pearl, glass, flat, line.',
    ],
    [
      'an unknown mood',
      { mood: 'angry' },
      'The avatar mood must be one of: idle, happy, excited, laughing, love, confused, surprised, sleeping.',
    ],
  ])('rejects %s', (_label, input, error) => {
    expect(parseAvatarStyle(input)).toEqual({ error })
  })
})
