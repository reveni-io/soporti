import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewFacts from './ReviewFacts.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')
const STARTED_TODAY_RE = /^\d{1,2}:51/
const STARTED_EARLIER_RE = /Dec 30/

const RUNNING = {
  status: 'running',
  kind: 'review_requested',
  requestedBy: 'priya-n',
  requestedAt: '2027-01-01T11:51:00Z',
  startedAt: '2027-01-01T11:54:00Z',
  finishedAt: null,
  commit: 'b71e04d9c2f1aa0e3b5c7d9e1f2a3b4c5d6e7f80',
  model: 'claude-haiku-5-5',
}

function factsOf() {
  const card = within(screen.getByRole('region', { name: 'This review' }))
  const values = card.getAllByRole('definition')

  return card.getAllByRole('term').map((term, index) => [term.textContent, values[index].textContent])
}

describe('ReviewFacts', () => {
  it('says who asked, how, when, how long it waited and how long it has been running', () => {
    render(<ReviewFacts review={RUNNING} now={NOW} />)

    const facts = factsOf()

    expect(facts.map(([label]) => label)).toEqual([
      'Asked by',
      'How',
      'Asked at',
      'Waited',
      'Running for',
      'Commit',
      'Model',
    ])
    expect(facts[0][1]).toBe('priya-n')
    expect(facts[1][1]).toBe('Review request')
    expect(facts[2][1]).toMatch(STARTED_TODAY_RE)
    expect(facts[3][1]).toBe('3 min')
    expect(facts[4][1]).toBe('6 min')
    expect(facts[5][1]).toBe('b71e04d')
    expect(facts[6][1]).toBe('claude-haiku-5-5')
  })

  it('says how long a finished review took and names nobody for a push', () => {
    render(
      <ReviewFacts
        review={{
          ...RUNNING,
          status: 'done',
          kind: 'synchronize',
          requestedBy: null,
          finishedAt: '2027-01-01T12:02:00Z',
        }}
        now={NOW}
      />
    )

    const facts = factsOf()

    expect(facts.map(([label]) => label)).toEqual(['How', 'Asked at', 'Waited', 'Took', 'Commit', 'Model'])
    expect(facts[0][1]).toBe('New commits')
    expect(facts[3][1]).toBe('8 min')
  })

  it('counts the wait of a review that has not started and gives the day of an older request', () => {
    render(
      <ReviewFacts
        review={{
          ...RUNNING,
          status: 'queued',
          kind: 'labeled',
          requestedAt: '2026-12-30T12:00:00Z',
          startedAt: null,
          commit: null,
          model: null,
        }}
        now={NOW}
      />
    )

    const facts = factsOf()

    expect(facts.map(([label]) => label)).toEqual(['Asked by', 'How', 'Asked at', 'Waiting for'])
    expect(facts[1][1]).toBe('Label')
    expect(facts[2][1]).toMatch(STARTED_EARLIER_RE)
    expect(facts[3][1]).toBe('48 h 0 min')
  })
})
