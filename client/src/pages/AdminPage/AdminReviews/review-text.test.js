import { describe, it, expect } from 'vitest'
import {
  countFiles,
  describeOpened,
  describePhases,
  describePlace,
  describePlaces,
  describeProgress,
  describeQueueTime,
  describeRowState,
  pullRequestPath,
  pullRequestUrl,
  shortSha,
  stepFillPercent,
  threadUrl,
} from './review-text.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const RUN = { kind: 'review_requested', step: 'finding', passesDone: 6, passesTotal: 49, checksDone: 0, checksTotal: 0 }
const PR = { reviewsDone: 1, commitsSinceReview: 0, hasCommitsSinceReview: false }
const ACTIVITY = { running: [], waiting: [], now: NOW }

describe('describeProgress', () => {
  it('counts the passes while looking for problems and the checks while checking the findings', () => {
    const checking = { ...RUN, step: 'checking', checksDone: 2, checksTotal: 5 }

    expect(describeProgress(RUN)).toBe('Looking for problems, 6 of 49 passes done')
    expect(describeProgress(RUN, { isShort: true })).toBe('6 of 49 passes')
    expect(describeProgress(checking)).toBe('Checking the findings, 2 of 5 done')
    expect(describeProgress(checking, { isShort: true })).toBe('2 of 5 findings checked')
  })

  it('names the step when there is nothing to count', () => {
    expect(describeProgress({ ...RUN, step: 'code' })).toBe('Getting the code')
    expect(describeProgress({ ...RUN, passesTotal: 0 })).toBe('Looking for problems')
    expect(describeProgress({ ...RUN, step: null })).toBe('Starting')
  })
})

describe('stepFillPercent', () => {
  it('fills the current step with what is done', () => {
    expect(stepFillPercent(RUN)).toBe(12)
    expect(stepFillPercent({ ...RUN, step: 'posting' })).toBe(0)
  })
})

describe('describePhases', () => {
  it('tells which step it is in words', () => {
    expect(describePhases(RUN)).toBe('Third of five steps. Looking for problems, 6 of 49 passes done')
    expect(describePhases({ ...RUN, step: 'posting' })).toBe('Last of five steps. Posting')
    expect(describePhases({ ...RUN, step: null })).toBe('First of five steps. Starting')
  })
})

describe('describePlace', () => {
  it('names the place in line', () => {
    expect(describePlace(1)).toBe('Next in line')
    expect(describePlace(3)).toBe('Third in line')
    expect(describePlace(12)).toBe('Number 12 in line')
  })
})

describe('describeQueueTime', () => {
  it('says when a push still waiting for more pushes starts, and otherwise when it was asked', () => {
    const asked = { requestedAt: '2027-01-01T11:58:00Z', startsAt: '2027-01-01T11:58:00Z', position: 1 }
    const delayed = { ...asked, startsAt: '2027-01-01T12:01:30Z' }

    expect(describeQueueTime(asked, NOW)).toBe('asked 2 min ago')
    expect(describeQueueTime(delayed, NOW)).toBe('starts in 1 min')
  })

  it('names who asked for a waiting review', () => {
    const asked = { requestedAt: '2027-01-01T11:58:00Z', startsAt: '2027-01-01T11:58:00Z', requestedBy: 'lee-chen' }

    expect(describeQueueTime(asked, NOW)).toBe('asked by lee-chen 2 min ago')
  })
})

describe('describePlaces', () => {
  it('does not assume how many reviews fit at once', () => {
    expect(describePlaces(1)).toBe('It takes the only place while it runs.')
    expect(describePlaces(2)).toBe('It takes one of the 2 places while it runs.')
  })
})

describe('countFiles', () => {
  it('counts one file in the singular and any other count in the plural', () => {
    expect(countFiles(1)).toBe('1 file')
    expect(countFiles(42)).toBe('42 files')
  })
})

describe('describeOpened', () => {
  it('says when the pull request was merged, closed or opened', () => {
    const pr = { state: 'open', openedAt: '2026-12-31T12:00:00Z', mergedAt: null, closedAt: null }

    expect(describeOpened(pr, NOW)).toBe('opened yesterday')
    expect(describeOpened({ ...pr, state: 'merged', mergedAt: '2027-01-01T07:00:00Z' }, NOW)).toBe('merged 5 h ago')
    expect(describeOpened({ ...pr, state: 'closed', closedAt: '2027-01-01T11:00:00Z' }, NOW)).toBe('closed 1 h ago')
    expect(describeOpened({ ...pr, openedAt: null }, NOW)).toBeNull()
  })
})

describe('describeRowState', () => {
  function rowWith(review, fields = {}) {
    return { ...PR, ...fields, review: { id: 40, reason: null, approved: null, finishedAt: null, ...review } }
  }

  it('shows a running review with its progress from the queue', () => {
    const running = [{ ...RUN, reviewId: 40 }]

    expect(describeRowState(rowWith({ status: 'running' }), { ...ACTIVITY, running })).toEqual({
      look: 'live',
      label: 'Reviewing',
      detail: '6 of 49 passes',
    })
    expect(describeRowState(rowWith({ status: 'running' }), ACTIVITY).detail).toBeNull()
  })

  it('shows a queued review with its place', () => {
    const waiting = [{ reviewId: 40, position: 2, startsAt: '2027-01-01T11:59:00Z' }]

    expect(describeRowState(rowWith({ status: 'queued' }), { ...ACTIVITY, waiting })).toEqual({
      look: 'queued',
      label: 'Queued',
      detail: 'Second in line',
    })
  })

  it('says when a push that waits for more pushes starts', () => {
    const waiting = [{ reviewId: 40, position: 1, startsAt: '2027-01-01T12:01:30Z' }]

    expect(describeRowState(rowWith({ status: 'queued' }), { ...ACTIVITY, waiting }).detail).toBe('Starts in 1 min')
  })

  it('gives the place of a push whose start is less than a second away instead of a wait of 0 s', () => {
    const waiting = [{ reviewId: 40, position: 1, startsAt: '2027-01-01T12:00:00.500Z' }]

    expect(describeRowState(rowWith({ status: 'queued' }), { ...ACTIVITY, waiting }).detail).toBe('Next in line')
  })

  it('shows when a review was posted, how many there are and the commits since', () => {
    const finishedAt = '2027-01-01T11:00:00Z'

    expect(describeRowState(rowWith({ status: 'done', finishedAt }), ACTIVITY)).toEqual({
      look: 'reviewed',
      label: 'Reviewed',
      detail: '1 h ago',
    })
    expect(
      describeRowState(
        rowWith(
          { status: 'done', approved: true, finishedAt: '2026-12-31T12:00:00Z' },
          { reviewsDone: 2, commitsSinceReview: 3, hasCommitsSinceReview: true }
        ),
        ACTIVITY
      )
    ).toEqual({ look: 'approved', label: 'Approved', detail: 'Yesterday, 2 reviews, 3 commits since' })
    expect(
      describeRowState(
        rowWith({ status: 'done', finishedAt }, { commitsSinceReview: 1, hasCommitsSinceReview: true }),
        ACTIVITY
      ).detail
    ).toBe('1 h ago, 1 commit since')
  })

  it('says the pull request changed without a count when its history was rewritten', () => {
    const row = rowWith(
      { status: 'done', finishedAt: '2027-01-01T11:00:00Z' },
      { commitsSinceReview: null, hasCommitsSinceReview: true }
    )

    expect(describeRowState(row, ACTIVITY).detail).toBe('1 h ago, force-pushed since')
  })

  it('shows a failed review with its reason', () => {
    const failedAt = '2027-01-01T11:20:00Z'

    expect(
      describeRowState(rowWith({ status: 'failed', reason: 'model_unavailable', finishedAt: failedAt }), ACTIVITY)
    ).toEqual({
      look: 'failed',
      label: 'Failed',
      detail: '40 min ago',
      note: 'The model did not answer',
      isWarning: true,
    })
    expect(describeRowState(rowWith({ status: 'failed', reason: 'other', finishedAt: failedAt }), ACTIVITY).note).toBe(
      'Something went wrong'
    )
  })

  it('shows a cancelled review with why it was cancelled', () => {
    const row = rowWith({ status: 'cancelled', reason: 'pr_closed', finishedAt: '2027-01-01T11:59:50Z' })

    expect(describeRowState(row, ACTIVITY)).toEqual({
      look: 'cancelled',
      label: 'Cancelled',
      detail: 'Just now',
      note: 'The pull request was closed before its turn',
    })
  })

  it('names who stopped a review cancelled from Soporti', () => {
    const row = rowWith({ status: 'cancelled', reason: 'by_admin', cancelledBy: 'Ada Lovelace', finishedAt: NOW })

    expect(describeRowState(row, ACTIVITY).note).toBe('Stopped by Ada Lovelace')
  })
})

describe('pullRequestUrl', () => {
  it('links the pull request on GitHub', () => {
    expect(pullRequestUrl({ repoFullName: 'acme/shop', prNumber: 12 })).toBe('https://github.com/acme/shop/pull/12')
  })
})

describe('pullRequestPath', () => {
  it('builds the address of the page of a reviewed pull request', () => {
    expect(pullRequestPath({ repoFullName: 'acme/shop', prNumber: 12 })).toBe('/admin/reviews/acme/shop/12')
  })
})

describe('shortSha', () => {
  it('keeps the first seven characters of a commit', () => {
    expect(shortSha('8c1f2ab94e0d7c3b21a6')).toBe('8c1f2ab')
  })
})

describe('threadUrl', () => {
  it('points to the thread of a comment inside the pull request on github', () => {
    expect(threadUrl({ repoFullName: 'acme/shop', prNumber: 1284 }, 9001)).toBe(
      'https://github.com/acme/shop/pull/1284#discussion_r9001'
    )
  })
})
