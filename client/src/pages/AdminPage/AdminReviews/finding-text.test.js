import { describe, it, expect } from 'vitest'
import { noFindingsFixture } from './__fixtures__/review-list.js'
import {
  answerModifier,
  answerParts,
  countAnswers,
  describeAnswered,
  describeSeverityCounts,
  hasNoFindings,
} from './finding-text.js'

const BY_ANSWER = { fixed: 2, declined: 1, closed_unanswered: 1, unanswered: 1 }

function pullRequestWith(findings, fields = {}) {
  return { reviewsDone: 1, findings: { ...noFindingsFixture, ...findings }, ...fields }
}

describe('answerModifier', () => {
  it('turns an answer state into a kebab-case class modifier', () => {
    expect(answerModifier('closed_unanswered')).toBe('closed-unanswered')
    expect(answerModifier('fixed')).toBe('fixed')
  })
})

describe('describeSeverityCounts', () => {
  it('names each severity with findings, the most severe first, and skips the ones without', () => {
    expect(describeSeverityCounts({ critical: 0, major: 1, minor: 3, nit: 2 })).toEqual([
      { severity: 'major', text: '1 major' },
      { severity: 'minor', text: '3 minor' },
      { severity: 'nit', text: '2 nit' },
    ])
  })
})

describe('describeAnswered', () => {
  it('counts as answered only the fixed and the declined ones, out of every finding with a thread', () => {
    expect(countAnswers(BY_ANSWER)).toBe(5)
    expect(describeAnswered(BY_ANSWER)).toBe('3 of 5 answered')
  })
})

describe('answerParts', () => {
  it('lists the answers there are in a fixed order, each with its count in words', () => {
    expect(answerParts({ ...BY_ANSWER, declined: 0 }).map(part => part.text)).toEqual([
      '2 fixed',
      '1 closed without an answer',
      '1 without an answer',
    ])
  })
})

describe('hasNoFindings', () => {
  it('is true only for a reviewed pull request without any finding, in a thread or in the text', () => {
    expect(hasNoFindings(pullRequestWith({}))).toBe(true)
    expect(hasNoFindings(pullRequestWith({ inText: 1 }))).toBe(false)
    expect(hasNoFindings(pullRequestWith({ bySeverity: { ...noFindingsFixture.bySeverity, nit: 1 } }))).toBe(false)
    expect(hasNoFindings(pullRequestWith({}, { reviewsDone: 0 }))).toBe(false)
  })
})
