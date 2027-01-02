import { describe, it, expect } from 'vitest'
import { describeAttention, isFailureNotice } from './attention-text.js'

const NOW = '2027-01-03T12:00:00Z'
const NO_SEVERITY = { critical: 0, major: 0, minor: 0, nit: 0 }

function openWith(fields) {
  return {
    state: 'open',
    review: { status: 'done', reason: null },
    attention: { findings: 1, bySeverity: NO_SEVERITY, waitingSince: '2027-01-02T10:00:00Z', ...fields },
  }
}

describe('describeAttention', () => {
  it('names the severity of a single finding and says it waits since yesterday', () => {
    const pr = openWith({ bySeverity: { ...NO_SEVERITY, major: 1 } })

    expect(describeAttention(pr, NOW)).toBe('A major finding has no answer since yesterday')
  })

  it('counts the days of the oldest finding and names the critical one among several', () => {
    const pr = openWith({
      findings: 3,
      bySeverity: { ...NO_SEVERITY, critical: 1, minor: 2 },
      waitingSince: '2027-01-01T09:00:00Z',
    })

    expect(describeAttention(pr, NOW)).toBe('3 findings have no answer for 2 days, one of them critical')
  })

  it('names the severity when every finding shares it', () => {
    const pr = openWith({ findings: 2, bySeverity: { ...NO_SEVERITY, minor: 2 } })

    expect(describeAttention(pr, NOW)).toBe('2 minor findings have no answer since yesterday')
  })

  it('counts the blocking findings when there are several of them', () => {
    const pr = openWith({ findings: 4, bySeverity: { ...NO_SEVERITY, major: 2, nit: 2 } })

    expect(describeAttention(pr, NOW)).toBe('4 findings have no answer since yesterday, 2 of them major')
  })

  it('says a merged pull request went in with a finding nobody answered', () => {
    const pr = { ...openWith({ bySeverity: { ...NO_SEVERITY, major: 1 } }), state: 'merged' }

    expect(describeAttention(pr, NOW)).toBe('Merged with a major finding nobody answered')
  })

  it('names the critical finding among several a merged pull request went in with', () => {
    const pr = {
      ...openWith({ findings: 3, bySeverity: { ...NO_SEVERITY, critical: 1, major: 2 } }),
      state: 'merged',
    }

    expect(describeAttention(pr, NOW)).toBe('Merged with 3 findings nobody answered, one of them critical')
  })

  it('says why the review failed when no finding gives notice', () => {
    const pr = {
      ...openWith({ findings: 0, waitingSince: null }),
      review: { status: 'failed', reason: 'github_unavailable' },
    }

    expect(describeAttention(pr, NOW)).toBe('GitHub did not answer')
  })
})

describe('isFailureNotice', () => {
  it('tells a notice of a failed review apart from one of findings and from none', () => {
    expect(isFailureNotice({ findings: 0 })).toBe(true)
    expect(isFailureNotice({ findings: 2 })).toBe(false)
    expect(isFailureNotice(null)).toBe(false)
  })
})
