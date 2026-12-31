import { describe, it, expect } from 'vitest'
import { findScene, isSameInstant, listSentInstants, sortInstants, toInstantSecond } from './instants.js'

const SCENES = [
  { id: 'hook', start: 0, end: 6, title: 'Hook' },
  { id: 'send', start: 6, end: 30, title: 'Send' },
]

describe('instants', () => {
  it('cuts a time down to its tenth of a second, so the end of a video never rounds past it', () => {
    expect(toInstantSecond(22.04)).toBe(22)
    expect(toInstantSecond(4.56)).toBe(4.5)
    expect(toInstantSecond(7.967)).toBe(7.9)
  })

  it('tells two instants apart by version and second', () => {
    expect(isSameInstant({ version: 1, second: 4 }, { version: 1, second: 4, scene: null })).toBe(true)
    expect(isSameInstant({ version: 1, second: 4 }, { version: 2, second: 4 })).toBe(false)
  })

  it('sorts instants by version, then by second', () => {
    const instants = [
      { version: 2, second: 1 },
      { version: 1, second: 9 },
      { version: 1, second: 3 },
    ]

    expect(sortInstants(instants)).toEqual([
      { version: 1, second: 3 },
      { version: 1, second: 9 },
      { version: 2, second: 1 },
    ])
  })

  it('finds the scene a second falls in, the last one past the end', () => {
    expect(findScene(SCENES, 5.9)).toBe(SCENES[0])
    expect(findScene(SCENES, 6)).toBe(SCENES[1])
    expect(findScene(SCENES, 30)).toBe(SCENES[1])
    expect(findScene([], 3)).toBeNull()
  })

  it('lists the instants already sent for one version, each second once', () => {
    const messages = [
      { role: 'user', instants: [{ version: 1, second: 4, scene: null }] },
      { role: 'assistant' },
      { role: 'user', instants: [{ version: 2, second: 7, scene: null }] },
      { role: 'user', instants: [{ version: 1, second: 4, scene: null }] },
    ]

    expect(listSentInstants(messages, 1)).toEqual([{ version: 1, second: 4, scene: null }])
  })
})
