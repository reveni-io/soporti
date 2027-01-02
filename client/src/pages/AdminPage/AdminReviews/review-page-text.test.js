import { describe, it, expect } from 'vitest'
import { describeOutcome, describeSize, stepStates } from './review-page-text.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const FINISHED_AT = '2027-01-01T11:58:00Z'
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
}

describe('describeSize', () => {
  it('counts the files and the lines added and removed', () => {
    expect(describeSize({ changedFiles: 42, additions: 1860, deletions: 420 })).toBe('42 files, +1,860 −420')
    expect(describeSize({ changedFiles: 1, additions: null, deletions: null })).toBe('1 file')
    expect(describeSize({ changedFiles: null, additions: null, deletions: null })).toBeNull()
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
