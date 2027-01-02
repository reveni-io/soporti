import { describe, it, expect } from 'vitest'
import { describeFacts, describeOthers, listBusy } from './review-facts-text.js'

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
    }

    expect(labelsOf(describeFacts(review, NOW)).slice(2)).toEqual(['Waited: 3 min', 'Took: 9 min'])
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
