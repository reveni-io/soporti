import { describe, it, expect } from 'vitest'
import {
  describeFound,
  describeNoPasses,
  describeOutcome,
  describeFinishedPassRows,
  describeOutcomeLine,
  describePassRows,
  describePassesDone,
  describeSize,
  passesOf,
  stepStates,
} from './review-page-text.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const FINISHED_AT = '2027-01-01T11:58:00Z'
const NOTHING_FOUND_YET = '0 possible problems so far, still to be checked'
const RESTART_TEXT_RE = /^Started again at \d{1,2}:\d{2}.*, after an update of Soporti\. Nothing was lost\.$/

const REVIEW = {
  id: 40,
  status: 'running',
  reason: null,
  restarts: 0,
  requestedAt: '2027-01-01T11:51:00Z',
  startedAt: '2027-01-01T11:54:00Z',
  finishedAt: null,
  step: 'finding',
  approved: null,
  changedFiles: 42,
  passes: [],
}

function pass(fields) {
  return {
    lens: 'security',
    part: null,
    parts: null,
    paths: null,
    status: 'waiting',
    startedAt: null,
    durationMs: null,
    proposed: null,
    ...fields,
  }
}

describe('describeSize', () => {
  it('counts the files and the lines added and removed', () => {
    expect(describeSize({ changedFiles: 42, additions: 1860, deletions: 420 })).toBe('42 files, +1,860 −420')
    expect(describeSize({ changedFiles: 1, additions: null, deletions: null })).toBe('1 file')
    expect(describeSize({ changedFiles: null, additions: null, deletions: null })).toBeNull()
  })
})

describe('describeOutcomeLine', () => {
  const DONE = { ...REVIEW, status: 'done', reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-1' }

  it('shows the outcome with its link when no action was taken', () => {
    expect(describeOutcomeLine(DONE, { outcome: 'Reviewed 2 min ago.', notice: null })).toEqual({
      text: 'Reviewed 2 min ago.',
      hasLink: true,
    })
  })

  it('shows only the result of a cancel that went through', () => {
    const notice = { text: 'Review cancelled. Nothing was posted on GitHub.', isError: false, isDone: true }

    expect(describeOutcomeLine(REVIEW, { outcome: null, notice })).toEqual({
      text: 'Review cancelled. Nothing was posted on GitHub.',
      hasLink: false,
    })
  })

  it('puts a refusal before the outcome and keeps its link', () => {
    const notice = { text: 'This review has already finished.', isError: false, isDone: false }

    expect(describeOutcomeLine(DONE, { outcome: 'Reviewed 2 min ago.', notice })).toEqual({
      text: 'This review has already finished. Reviewed 2 min ago.',
      hasLink: true,
    })
  })
})

describe('describeOutcome', () => {
  it('says nothing about a review running for the first time', () => {
    expect(describeOutcome(REVIEW, { now: NOW, waiting: [] })).toBeNull()
  })

  it('tells that a review started again after an update of Soporti', () => {
    const outcome = describeOutcome({ ...REVIEW, restarts: 1 }, { now: NOW, waiting: [] })

    expect(outcome).toMatch(RESTART_TEXT_RE)
  })

  it('tells the place of a queued review, and why it waits again after an update', () => {
    const queued = { ...REVIEW, status: 'queued', startedAt: null }

    expect(describeOutcome(queued, { now: NOW, waiting: [{ reviewId: REVIEW.id, position: 2 }] })).toBe(
      'Waiting its turn: second in line.'
    )
    expect(describeOutcome(queued, { now: NOW, waiting: [] })).toBe('Waiting its turn.')
    expect(describeOutcome({ ...queued, restarts: 1 }, { now: NOW, waiting: [] })).toBe(
      'Soporti was updated in the middle of this review, so it waits to start again. Nothing was lost.'
    )
  })

  it('tells when it finished and whether it approved the pull request', () => {
    const done = { ...REVIEW, status: 'done', finishedAt: FINISHED_AT }

    expect(describeOutcome(done, { now: NOW, waiting: [] })).toBe('Finished 2 min ago.')
    expect(describeOutcome({ ...done, approved: true }, { now: NOW, waiting: [] })).toBe(
      'Finished 2 min ago. It approved the pull request.'
    )
  })

  it('tells why it failed or was cancelled', () => {
    const ended = { ...REVIEW, finishedAt: FINISHED_AT }

    expect(
      describeOutcome({ ...ended, status: 'failed', reason: 'github_unavailable' }, { now: NOW, waiting: [] })
    ).toBe('Failed 2 min ago. GitHub did not answer.')
    expect(describeOutcome({ ...ended, status: 'cancelled', reason: 'superseded' }, { now: NOW, waiting: [] })).toBe(
      'Cancelled 2 min ago. A newer request took its place. Nothing was posted on GitHub.'
    )
    expect(describeOutcome({ ...ended, status: 'cancelled', reason: null }, { now: NOW, waiting: [] })).toBe(
      'Cancelled 2 min ago. Nothing was posted on GitHub.'
    )
  })

  it('says who cancelled it from Soporti, or only where when no name was kept', () => {
    const stopped = { ...REVIEW, finishedAt: FINISHED_AT, status: 'cancelled', reason: 'by_admin' }

    expect(describeOutcome({ ...stopped, cancelledBy: 'Ada Lovelace' }, { now: NOW, waiting: [] })).toBe(
      'Cancelled 2 min ago. Stopped by Ada Lovelace. Nothing was posted on GitHub.'
    )
    expect(describeOutcome({ ...stopped, cancelledBy: null }, { now: NOW, waiting: [] })).toBe(
      'Cancelled 2 min ago. Stopped from Soporti. Nothing was posted on GitHub.'
    )
  })
})

describe('stepStates', () => {
  it('marks the steps done, the one running and the ones to come', () => {
    expect(stepStates(REVIEW).map(step => step.state)).toEqual(['was', 'was', 'now', 'next', 'next'])
  })

  it('marks every step done once finished, none while queued, and where it stopped when it ended early', () => {
    expect(stepStates({ ...REVIEW, status: 'done' }).map(step => step.state)).toEqual([
      'was',
      'was',
      'was',
      'was',
      'was',
    ])
    expect(stepStates({ ...REVIEW, status: 'queued', step: null }).map(step => step.state)).toEqual([
      'next',
      'next',
      'next',
      'next',
      'next',
    ])
    expect(stepStates({ ...REVIEW, status: 'failed', step: 'reading' }).map(step => step.state)).toEqual([
      'was',
      'stopped',
      'next',
      'next',
      'next',
    ])
  })

  it('puts a started review on its first step until it names one, running or stopped', () => {
    expect(stepStates({ ...REVIEW, status: 'running', step: null }).map(step => step.state)).toEqual([
      'now',
      'next',
      'next',
      'next',
      'next',
    ])
    expect(stepStates({ ...REVIEW, status: 'cancelled', step: null }).map(step => step.state)).toEqual([
      'stopped',
      'next',
      'next',
      'next',
      'next',
    ])
  })

  it('marks no step of a review cancelled before it started', () => {
    expect(stepStates({ ...REVIEW, status: 'cancelled', startedAt: null, step: null }).map(step => step.state)).toEqual(
      ['next', 'next', 'next', 'next', 'next']
    )
  })
})

describe('describePassRows', () => {
  it('names each pass, what it looks at, how it goes and what it found', () => {
    const review = {
      ...REVIEW,
      passes: [
        pass({ lens: 'overview', status: 'completed', durationMs: 48_000 }),
        pass({
          lens: 'correctness',
          part: 1,
          parts: 2,
          paths: ['src/jobs/a.js', 'src/jobs/b.js'],
          status: 'completed',
          durationMs: 190_000,
          proposed: 2,
        }),
        pass({
          lens: 'correctness',
          part: 2,
          parts: 2,
          paths: ['db/schema.sql', 'test/a.test.js'],
          status: 'running',
          startedAt: '2027-01-01T11:54:55Z',
        }),
        pass({ lens: 'security', status: 'failed', durationMs: 65_000 }),
        pass({ lens: 'spec' }),
      ],
    }

    expect(describePassRows(review, NOW)).toEqual([
      {
        key: 'overview-0',
        name: 'Overview',
        target: { text: 'Summary, risk and effort', folders: [] },
        status: { text: 'Done in 48 s' },
        found: null,
      },
      {
        key: 'correctness-1',
        name: 'Correctness, part 1 of 2',
        target: { text: '2 files', folders: ['src/jobs'] },
        status: { text: 'Done in 3 min 10 s' },
        found: 2,
      },
      {
        key: 'correctness-2',
        name: 'Correctness, part 2 of 2',
        target: { text: '2 files', folders: ['db', 'test'] },
        status: { text: 'Running, 5 min 5 s', isLive: true },
        found: null,
      },
      {
        key: 'security-3',
        name: 'Security',
        target: { text: 'All 42 files', folders: [] },
        status: { text: 'Failed after 1 min 5 s' },
        found: null,
      },
      {
        key: 'spec-4',
        name: 'Spec',
        target: { text: 'The story or epic it links to', folders: [] },
        status: { text: 'Waiting', isMuted: true },
        found: null,
      },
    ])
  })

  it('groups the standards passes in one row, one per file', () => {
    const review = {
      ...REVIEW,
      passes: [
        pass({ lens: 'standards', paths: ['a.js'], status: 'completed', proposed: 3 }),
        pass({ lens: 'standards', paths: ['b.js'], status: 'completed', proposed: 1 }),
        pass({ lens: 'standards', paths: ['c.js'], status: 'running', startedAt: '2027-01-01T11:59:00Z' }),
      ],
    }

    expect(describePassRows(review, NOW)).toEqual([
      {
        key: 'standards',
        name: 'Standards',
        target: { text: 'Each file on its own', folders: [] },
        status: { text: 'Running, 2 of 3 files', isLive: true },
        found: 4,
      },
    ])
  })

  it('tells where the passes stopped when the review ended before they finished', () => {
    const review = {
      ...REVIEW,
      status: 'cancelled',
      finishedAt: '2027-01-01T11:58:00Z',
      passes: [
        pass({ lens: 'security', status: 'running', startedAt: '2027-01-01T11:56:00Z' }),
        pass({ lens: 'spec' }),
        pass({ lens: 'standards', paths: ['a.js'], status: 'completed', proposed: 0 }),
        pass({ lens: 'standards', paths: ['b.js'] }),
      ],
    }

    expect(describePassRows(review, NOW).map(row => row.status)).toEqual([
      { text: 'Stopped at 2 min', isMuted: true },
      { text: 'Not started', isMuted: true },
      { text: 'Stopped at 1 of 2 files', isMuted: true },
    ])
  })

  it('shows a pass that started a moment after the page clock as running for 0 s, never below zero', () => {
    const review = { ...REVIEW, passes: [pass({ status: 'running', startedAt: '2027-01-01T12:00:00.100Z' })] }

    expect(describePassRows(review, NOW)[0].status).toEqual({ text: 'Running, 0 s', isLive: true })
  })

  it('names no folder when the files of a part spread over more than two', () => {
    const review = {
      ...REVIEW,
      passes: [pass({ lens: 'correctness', part: 1, parts: 2, paths: ['a/x.js', 'b/y.js', 'c/z.js'] })],
    }

    expect(describePassRows(review, NOW)[0].target).toEqual({ text: '3 files', folders: [] })
  })

  it('names no folder when a file of the part sits at the root of the repository', () => {
    const review = {
      ...REVIEW,
      passes: [pass({ lens: 'correctness', part: 1, parts: 2, paths: ['README.md', 'src/a.js', 'src/b.js'] })],
    }

    expect(describePassRows(review, NOW)[0].target).toEqual({ text: '3 files', folders: [] })
  })

  it('says the only file when the pull request changes one', () => {
    const review = { ...REVIEW, changedFiles: 1, passes: [pass({ status: 'completed', durationMs: 1000 })] }

    expect(describePassRows(review, NOW)[0].target).toEqual({ text: 'The only file', folders: [] })
  })

  it('tells the standards files that failed and that they wait while none of them runs', () => {
    const standards = status => pass({ lens: 'standards', paths: [`${status}.js`], status, durationMs: 1000 })
    const waiting = { ...REVIEW, passes: [standards('waiting'), standards('waiting')] }
    const paused = { ...REVIEW, passes: [standards('completed'), standards('waiting')] }
    const failed = { ...REVIEW, passes: [standards('completed'), standards('failed')] }

    expect(describePassRows(waiting, NOW)[0].status).toEqual({ text: 'Waiting', isMuted: true })
    expect(describePassRows(paused, NOW)[0].status).toEqual({ text: 'Waiting, 1 of 2 files done', isMuted: true })
    expect(describePassRows(failed, NOW)[0].status).toEqual({ text: 'Done, 2 files, 1 failed' })
  })

  it('counts a standards group of one file in the singular', () => {
    const standards = status => pass({ lens: 'standards', paths: ['a.js'], status, durationMs: 1000 })

    expect(describePassRows({ ...REVIEW, passes: [standards('completed')] }, NOW)[0].status).toEqual({
      text: 'Done, 1 file',
    })
    expect(describePassRows({ ...REVIEW, status: 'failed', passes: [standards('waiting')] }, NOW)[0].status).toEqual({
      text: 'Stopped at 0 of 1 file',
      isMuted: true,
    })
  })
})

describe('describePassesDone', () => {
  it('counts the passes that finished, well or not', () => {
    expect(
      describePassesDone([pass({ status: 'completed' }), pass({ status: 'failed' }), pass({ status: 'running' })])
    ).toBe('2 of 3 passes done')
  })
})

describe('describeFound', () => {
  it('adds up what the passes found, still to be checked while it looks for problems', () => {
    const passes = [pass({ status: 'completed', proposed: 2 }), pass({ status: 'completed', proposed: 5 })]

    expect(describeFound({ ...REVIEW, passes })).toBe('7 possible problems so far, still to be checked')
    expect(describeFound({ ...REVIEW, step: 'checking', passes })).toBe('7 possible problems found')
    expect(describeFound({ ...REVIEW, status: 'done', passes: [pass({ status: 'completed', proposed: 1 })] })).toBe(
      '1 possible problem found'
    )
  })

  it('counts nothing found yet while the review waits, even after an update that stopped it while checking', () => {
    const passes = [pass({ status: 'completed', proposed: 3 })]

    expect(describeFound({ ...REVIEW, status: 'queued', passes })).toBe(NOTHING_FOUND_YET)
    expect(describeFound({ ...REVIEW, status: 'queued', restarts: 1, startedAt: null, step: 'checking', passes })).toBe(
      NOTHING_FOUND_YET
    )
  })
})

describe('describeFinishedPassRows', () => {
  const DONE = { ...REVIEW, status: 'done', finishedAt: FINISHED_AT }

  it('tells how long each pass took, what it proposed and what made it to GitHub', () => {
    const review = {
      ...DONE,
      passes: [
        pass({ lens: 'overview', status: 'completed', durationMs: 52_000, proposed: 0, posted: 0 }),
        pass({
          lens: 'correctness',
          part: 1,
          parts: 2,
          paths: ['src/cart/a.js', 'src/cart/b.js'],
          status: 'completed',
          durationMs: 278_000,
          proposed: 4,
          posted: 2,
        }),
        pass({ lens: 'security', status: 'failed', durationMs: 65_000, posted: 0 }),
      ],
    }

    expect(describeFinishedPassRows(review)).toEqual([
      {
        key: 'overview-0',
        name: 'Overview',
        target: { text: 'Summary, risk and effort', folders: [] },
        took: '52 s',
        proposed: null,
        posted: null,
      },
      {
        key: 'correctness-1',
        name: 'Correctness, part 1 of 2',
        target: { text: '2 files', folders: ['src/cart'] },
        took: '4 min 38 s',
        proposed: 4,
        posted: 2,
      },
      {
        key: 'security-2',
        name: 'Security',
        target: { text: 'All 42 files', folders: [] },
        took: 'Failed after 1 min 5 s',
        proposed: null,
        posted: 0,
      },
    ])
  })

  it('counts the standards files together and gives the time of one file on average', () => {
    const standards = fields => pass({ lens: 'standards', status: 'completed', posted: 1, ...fields })
    const review = {
      ...DONE,
      passes: [
        standards({ paths: ['a.js'], durationMs: 20_000, proposed: 3 }),
        standards({ paths: ['b.js'], durationMs: 24_000, proposed: 1 }),
        standards({ paths: ['c.js'], status: 'failed', durationMs: 22_000, posted: 0 }),
      ],
    }

    expect(describeFinishedPassRows(review)).toEqual([
      {
        key: 'standards',
        name: 'Standards',
        target: { text: '3 files, each on its own', folders: [] },
        took: '22 s per file, 1 failed',
        proposed: 4,
        posted: 2,
      },
    ])
  })

  it('leaves out what was posted when the review did not keep it, and says the standards passes never started', () => {
    const review = {
      ...DONE,
      passes: [
        pass({ status: 'completed', durationMs: 1000, proposed: 1, posted: null }),
        pass({ lens: 'standards', paths: ['a.js'] }),
      ],
    }

    expect(describeFinishedPassRows(review).map(row => [row.took, row.posted])).toEqual([
      ['1 s', null],
      ['Not started', null],
    ])
  })
})

describe('passesOf', () => {
  it('gives no passes while the review waits, even those of a run that an update interrupted', () => {
    const passes = [pass({ status: 'running', startedAt: '2027-01-01T11:50:00Z' })]

    expect(passesOf({ ...REVIEW, status: 'queued', restarts: 1, passes })).toEqual([])
    expect(passesOf({ ...REVIEW, passes })).toEqual(passes)
  })
})

describe('describeNoPasses', () => {
  it('says when the passes start, that the review stopped before them or that a finished one has none on record', () => {
    expect(describeNoPasses({ ...REVIEW, step: 'reading' })).toBe(
      'The passes start once Soporti has read the pull request.'
    )
    expect(describeNoPasses({ ...REVIEW, status: 'failed' })).toBe('It stopped before looking for problems.')
    expect(describeNoPasses({ ...REVIEW, status: 'done' })).toBe('No passes were recorded for this review.')
  })
})
