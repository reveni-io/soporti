import { describe, it, expect } from 'vitest'
import { describeRow, isWarning } from './guard-try.js'

function row(overrides) {
  return {
    questionId: 'q1',
    question: 'Is it late?',
    answer: 'No',
    confidence: 0.94,
    flagged: false,
    unsure: false,
    ...overrides,
  }
}

describe('guard-try', () => {
  it('counts a row as a warning when it is flagged or unsure', () => {
    expect(isWarning(row())).toBe(false)
    expect(isWarning(row({ flagged: true }))).toBe(true)
    expect(isWarning(row({ unsure: true }))).toBe(true)
  })

  it('describes each outcome in plain words, a missing answer and a warn answer first', () => {
    expect(describeRow(row(), 0.7)).toEqual({ tone: 'ok', status: 'All good', text: 'Jev is 94% sure.' })
    expect(describeRow(row({ flagged: true, unsure: true, confidence: 0.5 }), 0.7)).toEqual({
      tone: 'warn',
      status: 'Warn',
      text: 'Marked Warn. Jev is 50% sure.',
    })
    expect(describeRow(row({ unsure: true, confidence: 0.55 }), 0.7)).toEqual({
      tone: 'warn',
      status: 'Not sure',
      text: 'Jev is only 55% sure, below the 70% you asked for.',
    })
    expect(describeRow(row({ answer: null, unsure: true, confidence: 0 }), null)).toEqual({
      tone: 'warn',
      status: 'Warn',
      text: 'Jev gave no answer.',
    })
  })
})
