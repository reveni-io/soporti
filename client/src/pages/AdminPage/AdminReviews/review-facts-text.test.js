import { describe, it, expect } from 'vitest'
import { describeFacts, describeOthers, describeTimes, listBusy } from './review-facts-text.js'

const NOW = new Date('2027-01-01T12:00:00Z')

function labelsOf(facts) {
  return facts.map(fact => `${fact.label}: ${fact.value}`)
}

describe('describeFacts', () => {
  it('tells how long the review waited and ran, and how long it took once it ended', () => {
    const review = {
      status: 'done',
      kind: 'synchronize',
      requestedBy: null,
      requestedAt: '2027-01-01T11:40:00Z',
      startedAt: '2027-01-01T11:43:00Z',
      finishedAt: '2027-01-01T11:52:00Z',
      restarts: 0,
      commit: null,
      model: null,
      standards: [],
      stories: [],
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
    }

    expect(labelsOf(describeFacts(review, NOW)).slice(2, 4)).toEqual(['Waited: 3 min', 'Took: 9 min'])
    expect(describeFacts(review, NOW)[0]).toEqual({ label: 'How', value: 'New commits' })
  })

  it('names a review asked from Soporti as such', () => {
    const review = {
      status: 'queued',
      kind: 'soporti',
      requestedBy: 'Ada Lovelace',
      requestedAt: '2027-01-01T11:59:00Z',
      startedAt: null,
      finishedAt: null,
      restarts: 0,
      commit: null,
      model: null,
    }

    expect(labelsOf(describeFacts(review, NOW)).slice(0, 2)).toEqual(['Asked by: Ada Lovelace', 'How: Soporti'])
  })

  it('names who moved a review up and who cancelled it', () => {
    const review = {
      status: 'cancelled',
      kind: 'review_requested',
      requestedBy: 'jun-park',
      requestedAt: '2027-01-01T11:40:00Z',
      startedAt: '2027-01-01T11:43:00Z',
      finishedAt: '2027-01-01T11:45:00Z',
      restarts: 0,
      movedUpBy: 'Grace Hopper',
      cancelledBy: 'Ada Lovelace',
      commit: null,
      model: null,
    }

    const facts = describeFacts(review, NOW).filter(fact => fact.label !== 'Asked at')

    expect(labelsOf(facts)).toEqual([
      'Asked by: jun-park',
      'How: Review request',
      'Moved up by: Grace Hopper',
      'Waited: 3 min',
      'Took: 2 min',
      'Cancelled by: Ada Lovelace',
    ])
  })

  it('leaves out how a review recovered from github was asked for when its text did not say', () => {
    const review = {
      status: 'done',
      kind: null,
      requestedBy: null,
      requestedAt: '2026-12-10T09:30:00Z',
      startedAt: null,
      finishedAt: '2026-12-10T09:30:00Z',
      restarts: 0,
      commit: 'deadbeef1234',
      model: null,
    }

    expect(describeFacts(review, NOW).map(fact => fact.label)).toEqual(['Asked at', 'Commit'])
  })

  it('leaves out the wait of a review that started again after an update of Soporti', () => {
    const review = {
      status: 'running',
      kind: 'review_requested',
      requestedBy: 'priya-n',
      requestedAt: '2027-01-01T11:20:00Z',
      startedAt: '2027-01-01T11:55:00Z',
      finishedAt: null,
      restarts: 1,
      commit: null,
      model: null,
    }

    const labels = describeFacts(review, NOW).map(fact => fact.label)

    expect(labels).toEqual(['Asked by', 'How', 'Asked at', 'Running for'])
  })
})

describe('describeFacts of a finished review', () => {
  const DONE = {
    status: 'done',
    kind: 'review_requested',
    requestedBy: 'jun-park',
    requestedAt: '2027-01-01T11:40:00Z',
    startedAt: '2027-01-01T11:43:00Z',
    finishedAt: '2027-01-01T11:51:00Z',
    restarts: 0,
    commit: '41d09ce5b1',
    model: 'claude-haiku-5-5',
    standards: ['AGENTS.md', 'docs/css.md'],
    stories: [],
    inputTokens: 2_100_000,
    outputTokens: 38_000,
    cachedInputTokens: 1_848_000,
  }

  it('adds the spec, the standards it read and the tokens it read and wrote, before the model', () => {
    expect(labelsOf(describeFacts(DONE, NOW)).slice(5)).toEqual([
      'Commit: 41d09ce',
      'Spec: No story linked',
      'Standards: AGENTS.md docs/css.md',
      'Tokens read: 2.1 M, 88% cached',
      'Tokens written: 38 k',
      'Model: claude-haiku-5-5',
    ])
  })

  it('names the linked stories, says when no standards were found and counts a few tokens as they are', () => {
    const review = {
      ...DONE,
      standards: [],
      stories: [4120, 4121],
      inputTokens: 900,
      cachedInputTokens: 0,
      outputTokens: 0,
    }

    expect(labelsOf(describeFacts(review, NOW)).slice(6, 10)).toEqual([
      'Spec: sc-4120, sc-4121',
      'Standards: None found',
      'Tokens read: 900, 0% cached',
      'Tokens written: 0',
    ])
    expect(labelsOf(describeFacts({ ...review, inputTokens: 0 }, NOW))).toContain('Tokens read: 0')
  })

  it('counts in millions a number of tokens that would round to a thousand thousands', () => {
    const labels = outputTokens => labelsOf(describeFacts({ ...DONE, outputTokens }, NOW))

    expect(labels(999_499)).toContain('Tokens written: 999 k')
    expect(labels(999_600)).toContain('Tokens written: 1 M')
  })

  it('leaves the details out of a review recovered from GitHub and of one that has not finished', () => {
    const labels = review => describeFacts(review, NOW).map(fact => fact.label)

    expect(labels({ ...DONE, startedAt: null })).not.toContain('Tokens read')
    expect(labels({ ...DONE, status: 'running', finishedAt: null })).not.toContain('Spec')
    expect(labels({ ...DONE, status: 'failed' })).not.toContain('Standards')
  })
})

describe('describeTimes', () => {
  const DONE = {
    status: 'done',
    startedAt: '2027-01-01T11:43:00Z',
    finishedAt: '2027-01-01T11:51:20Z',
    steps: [
      { name: 'code', startedAt: '2027-01-01T11:43:00Z', durationMs: 14_000 },
      { name: 'reading', startedAt: '2027-01-01T11:43:14Z', durationMs: 25_000 },
      { name: 'finding', startedAt: '2027-01-01T11:43:39Z', durationMs: 310_000 },
      { name: 'checking', startedAt: '2027-01-01T11:48:49Z', durationMs: 123_000 },
      { name: 'posting', startedAt: '2027-01-01T11:50:52Z', durationMs: 8000 },
    ],
  }

  it('tells where the time of a finished review went, step by step', () => {
    expect(describeTimes(DONE)).toEqual({
      title: 'Where the 8 min went',
      facts: [
        { label: 'Getting the code', value: '14 s' },
        { label: 'Reading the pull request', value: '25 s' },
        { label: 'Looking for problems', value: '5 min 10 s' },
        { label: 'Checking the findings', value: '2 min 3 s' },
        { label: 'Posting', value: '8 s' },
      ],
    })
  })

  it('adds up a step that ran twice after an update of Soporti and leaves out one still open', () => {
    const steps = [
      { name: 'code', startedAt: '2027-01-01T11:43:00Z', durationMs: 10_000 },
      { name: 'code', startedAt: '2027-01-01T11:45:00Z', durationMs: 5000 },
      { name: 'reading', startedAt: '2027-01-01T11:45:05Z', durationMs: null },
    ]

    expect(describeTimes({ ...DONE, steps }).facts).toEqual([{ label: 'Getting the code', value: '15 s' }])
  })

  it('has nothing to tell for a review that did not finish, one recovered from GitHub or one with no steps', () => {
    expect(describeTimes({ ...DONE, status: 'failed' })).toBeNull()
    expect(describeTimes({ ...DONE, startedAt: null })).toBeNull()
    expect(describeTimes({ ...DONE, steps: [] })).toBeNull()
  })
})

describe('describeOthers', () => {
  it('names the other reviews, and a question being answered as a question', () => {
    const running = [
      { jobId: 1, reviewId: 39, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 },
      { jobId: 2, reviewId: null, kind: 'mention', repoFullName: 'acme/shop', prNumber: 1290 },
    ]
    const activity = { concurrency: 2, running, waiting: [] }

    expect(describeOthers({ id: 40, status: 'queued' }, { activity, now: NOW }).busyLead).toBe('Now it is working on')
    expect(
      describeOthers(
        { id: 40, status: 'queued' },
        { activity: { ...activity, running: running.slice(0, 1) }, now: NOW }
      ).busyLead
    ).toBe('Now it is reviewing')
    expect(describeOthers({ id: 39, status: 'running' }, { activity, now: NOW }).busyLead).toBe('The other one is')
  })

  it('counts the wait of each review in line, but not of one that waits again after an update', () => {
    const waiting = [
      { jobId: 3, reviewId: 41, position: 1, restarts: 0, requestedAt: '2027-01-01T11:55:00Z', startsAt: null },
      { jobId: 4, reviewId: 42, position: 2, restarts: 1, requestedAt: '2027-01-01T11:30:00Z', startsAt: null },
    ]
    const activity = { concurrency: 1, running: [], waiting }

    expect(describeOthers({ id: 40, status: 'running' }, { activity, now: NOW }).waiting.map(job => job.wait)).toEqual([
      '5 min',
      'Waiting again after an update',
    ])
  })
})

describe('listBusy', () => {
  it('lists the pull requests in words and marks the ones that are questions', () => {
    const jobs = [
      { kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 },
      { kind: 'mention', repoFullName: 'acme/shop', prNumber: 1290 },
    ]

    expect(listBusy(jobs)).toEqual([
      { type: 'element', value: 'acme/orders#512', isQuestion: false },
      { type: 'literal', value: ' and ' },
      { type: 'element', value: 'acme/shop#1290', isQuestion: true },
    ])
  })
})
