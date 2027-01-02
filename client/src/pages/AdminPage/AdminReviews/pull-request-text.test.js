import { describe, it, expect } from 'vitest'
import {
  countRecoveredTextFindings,
  describeAbout,
  describeCommitsSinceReview,
  describeRecoveredTextFindings,
  describeReviewAgain,
  describeRound,
  describeTextOnlyTitle,
  describeTextOnlyWhere,
} from './pull-request-text.js'
import { formatClock } from './review-time.js'

const NOW = new Date(2027, 0, 2, 14)
const REQUESTED_AT = new Date(2027, 0, 2, 13, 10)
const STARTED_AT = new Date(2027, 0, 2, 13, 12)
const FINISHED_AT = new Date(2027, 0, 2, 13, 17)

function review(fields) {
  return {
    id: 41,
    status: 'done',
    reason: null,
    kind: 'mention_command',
    requestedBy: 'marcus-w',
    requestedAt: REQUESTED_AT,
    startedAt: STARTED_AT,
    finishedAt: FINISHED_AT,
    commit: '8c1f2ab94e0d7c3b21a6',
    approved: false,
    recovered: false,
    textFindings: null,
    found: 1,
    checkedFixes: 1,
    ...fields,
  }
}

describe('describeTextOnlyTitle', () => {
  it('says how many more there are beside the threaded ones, or how many in all', () => {
    expect(describeTextOnlyTitle(3, true)).toBe('3 more, only in the review text')
    expect(describeTextOnlyTitle(1, false)).toBe('1 finding, only in the review text')
    expect(describeTextOnlyTitle(2, false)).toBe('2 findings, only in the review text')
  })
})

describe('describeTextOnlyWhere', () => {
  it('says a finding is outside the changed lines, or names its category', () => {
    expect(describeTextOnlyWhere({ placement: 'outside_diff', category: 'bug' })).toBe('Outside the changed lines')
    expect(describeTextOnlyWhere({ placement: 'nitpick', category: 'maintainability' })).toBe('Maintainability')
    expect(describeTextOnlyWhere({ placement: 'inline_in_body', category: null })).toBeNull()
  })
})

describe('countRecoveredTextFindings', () => {
  it('adds up the findings in the text of the reviews recovered from github', () => {
    expect(
      countRecoveredTextFindings([
        review({ recovered: true, textFindings: 2 }),
        review({ recovered: true, textFindings: null }),
        review({ recovered: false, textFindings: 5 }),
        review({ recovered: true, textFindings: 1 }),
      ])
    ).toBe(3)
  })
})

describe('describeRecoveredTextFindings', () => {
  it('says how many come from recovered reviews, in the singular or the plural', () => {
    expect(describeRecoveredTextFindings(1)).toBe(
      '1 of them comes from reviews recovered from GitHub, which kept only how many there were.'
    )
    expect(describeRecoveredTextFindings(2)).toBe(
      '2 of them come from reviews recovered from GitHub, which kept only how many there were.'
    )
  })
})

describe('describeCommitsSinceReview', () => {
  it('counts the commits after the last review, or says the branch was force-pushed', () => {
    expect(describeCommitsSinceReview({ hasCommitsSinceReview: true, commitsSinceReview: 1 })).toBe(
      '1 commit since the last review'
    )
    expect(describeCommitsSinceReview({ hasCommitsSinceReview: true, commitsSinceReview: 3 })).toBe(
      '3 commits since the last review'
    )
    expect(describeCommitsSinceReview({ hasCommitsSinceReview: true, commitsSinceReview: null })).toBe(
      'Force-pushed since the last review'
    )
    expect(describeCommitsSinceReview({ hasCommitsSinceReview: false, commitsSinceReview: 0 })).toBeNull()
  })
})

describe('describeRound', () => {
  it('names a finished review by its place, when and on which commit it ran, what it found and who asked', () => {
    expect(describeRound(review({}), { number: 2, now: NOW })).toEqual({
      title: 'Second review',
      when: { text: `Today at ${formatClock(FINISHED_AT)}, on`, sha: '8c1f2ab' },
      result: '1 new finding, 1 checked as fixed',
      asked: 'Asked by marcus-w with a mention. Waited 2 min, took 5 min.',
      isRecovered: false,
    })
  })

  it('counts the findings of the first review without calling them new, and says when it approved', () => {
    const first = describeRound(review({ found: 6, checkedFixes: 0, kind: 'review_requested' }), {
      number: 1,
      now: NOW,
    })
    const clean = describeRound(review({ found: 0, checkedFixes: 0, approved: true }), { number: 3, now: NOW })

    expect(first.result).toBe('6 findings')
    expect(first.asked).toBe('Asked by marcus-w with a review request. Waited 2 min, took 5 min.')
    expect(clean.result).toBe('No findings, approved')
    expect(clean.title).toBe('Third review')
  })

  it('says a review was asked from Soporti, and by which admin', () => {
    const round = describeRound(review({ kind: 'soporti', requestedBy: 'Ada Lovelace' }), { number: 1, now: NOW })

    expect(round.asked).toBe('Asked by Ada Lovelace from Soporti. Waited 2 min, took 5 min.')
  })

  it('tells a review that waits, runs, failed or was cancelled', () => {
    const queued = review({ status: 'queued', startedAt: null, finishedAt: null, kind: 'synchronize' })
    const running = review({ status: 'running', finishedAt: null })

    expect(describeRound(queued, { number: 4, now: NOW })).toMatchObject({
      result: 'Waiting its turn',
      asked: 'Started by new commits.',
      when: { text: `Today at ${formatClock(REQUESTED_AT)}, on`, sha: '8c1f2ab' },
    })
    expect(describeRound(running, { number: 4, now: NOW })).toMatchObject({
      result: 'Reviewing now',
      asked: 'Asked by marcus-w with a mention. Waited 2 min.',
    })
    expect(
      describeRound(review({ status: 'failed', reason: 'model_unavailable' }), { number: 1, now: NOW }).result
    ).toBe('Failed. The model did not answer')
    expect(describeRound(review({ status: 'cancelled', reason: 'superseded' }), { number: 1, now: NOW }).result).toBe(
      'Cancelled. A newer request took its place'
    )
    expect(describeRound(review({ status: 'cancelled', reason: null }), { number: 1, now: NOW }).result).toBe(
      'Cancelled'
    )
  })

  it('leaves out what a review recovered from github never kept, and what is missing', () => {
    const recovered = review({ recovered: true, requestedBy: null, kind: null, startedAt: null, commit: null })

    expect(describeRound(recovered, { number: 11, now: NOW })).toEqual({
      title: 'Review 11',
      when: { text: `Today at ${formatClock(FINISHED_AT)}`, sha: null },
      result: '1 new finding, 1 checked as fixed',
      asked: null,
      isRecovered: true,
    })
    expect(
      describeRound(
        review({ requestedAt: null, startedAt: null, finishedAt: null, requestedBy: null, kind: 'other' }),
        {
          number: 1,
          now: NOW,
        }
      )
    ).toMatchObject({ when: { text: 'On', sha: '8c1f2ab' }, asked: null })
    expect(
      describeRound(review({ requestedAt: null, startedAt: null, finishedAt: null, commit: null }), {
        number: 1,
        now: NOW,
      }).when
    ).toBeNull()
  })
})

describe('describeAbout', () => {
  it('lists the summary and the facts of the pull request', () => {
    expect(
      describeAbout({
        summary: 'Keeps the scroll.',
        risk: 'low',
        effort: 2,
        branch: 'cart-scroll',
        ciState: 'completed',
      })
    ).toEqual({
      summary: 'Keeps the scroll.',
      facts: [
        { label: 'Merge risk', value: 'Low' },
        { label: 'Effort to review', value: '2 of 5' },
        { label: 'Branch', value: 'cart-scroll', isMono: true },
        { label: 'Checks', value: 'Passing' },
      ],
    })
  })

  it('leaves out the facts it does not have, and gives nothing when it has none', () => {
    expect(describeAbout({ summary: null, risk: null, effort: null, branch: null, ciState: 'failed' })).toEqual({
      summary: null,
      facts: [{ label: 'Checks', value: 'Failing' }],
    })
    expect(describeAbout({ summary: null, risk: null, effort: null, branch: null, ciState: 'unknown' })).toBeNull()
  })
})

describe('describeReviewAgain', () => {
  const OPEN = { repoFullName: 'acme/shop', prNumber: 1284, state: 'open' }

  it('offers a new review of an open pull request, or one whose state is not known', () => {
    const reviews = [{ status: 'failed' }, { status: 'done' }]

    expect(describeReviewAgain(OPEN, { reviews, queuePlace: null })).toEqual({ label: 'Review again', isBusy: false })
    expect(describeReviewAgain({ ...OPEN, state: null }, { reviews: [], queuePlace: null })).toEqual({
      label: 'Review again',
      isBusy: false,
    })
  })

  it('says where a review that waits stands in the queue, and that one runs', () => {
    const queued = [{ status: 'queued' }, { status: 'done' }]

    expect(describeReviewAgain(OPEN, { reviews: queued, queuePlace: 3 })).toEqual({
      label: 'Queued, third in line',
      isBusy: true,
    })
    expect(describeReviewAgain(OPEN, { reviews: queued, queuePlace: 12 }).label).toBe('Queued, number 12 in line')
    expect(describeReviewAgain(OPEN, { reviews: queued, queuePlace: null }).label).toBe('Queued')
    expect(describeReviewAgain(OPEN, { reviews: [{ status: 'running' }], queuePlace: null })).toEqual({
      label: 'Reviewing now',
      isBusy: true,
    })
  })

  it('offers nothing for a merged or closed pull request', () => {
    expect(describeReviewAgain({ ...OPEN, state: 'merged' }, { reviews: [], queuePlace: null })).toBeNull()
    expect(describeReviewAgain({ ...OPEN, state: 'closed' }, { reviews: [], queuePlace: null })).toBeNull()
  })
})
