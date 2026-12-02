import { describe, it, expect } from 'vitest'
import {
  customQuestion,
  removeAt,
  replaceAt,
  toFraction,
  toggleMinConfidence,
  toPercent,
  yesNoQuestion,
} from './question-set.js'

describe('question-set', () => {
  it('starts a yes / no question that warns on yes, with its own id', () => {
    const first = yesNoQuestion()
    const second = yesNoQuestion()

    expect(first).toEqual({
      id: expect.any(String),
      text: '',
      answers: [
        { label: 'Yes', flag: true },
        { label: 'No', flag: false },
      ],
    })
    expect(first.id).not.toBe(second.id)
  })

  it('starts a question with two blank answers that never warn', () => {
    expect(customQuestion()).toEqual({
      id: expect.any(String),
      text: '',
      answers: [
        { label: '', flag: false },
        { label: '', flag: false },
      ],
    })
  })

  it('replaces and removes an item by position without touching the list', () => {
    const list = ['a', 'b', 'c']

    expect(replaceAt(list, 1, 'x')).toEqual(['a', 'x', 'c'])
    expect(removeAt(list, 0)).toEqual(['b', 'c'])
    expect(list).toEqual(['a', 'b', 'c'])
  })

  it('converts the not sure level between a fraction and a whole percent', () => {
    expect(toPercent(0.72)).toBe(72)
    expect(toFraction('85')).toBe(0.85)
  })

  it('turns the not sure level on at 70% and off again', () => {
    expect(toggleMinConfidence(null)).toBe(0.7)
    expect(toggleMinConfidence(0.85)).toBeNull()
  })
})
