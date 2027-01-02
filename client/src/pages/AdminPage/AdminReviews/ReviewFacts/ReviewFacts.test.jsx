import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { describeFacts } from '../review-facts-text.js'
import { formatClock } from '../review-time.js'
import ReviewFacts from './ReviewFacts.jsx'

const NOW = new Date(2027, 0, 1, 12)
const ASKED_TODAY = new Date(2027, 0, 1, 11, 51).toISOString()
const ASKED_LAST_YEAR = new Date(2026, 11, 30, 12).toISOString()

function factsOf() {
  const card = within(screen.getByRole('region', { name: 'This review' }))
  const values = card.getAllByRole('definition')

  return card.getAllByRole('term').map((term, index) => [term.textContent, values[index].textContent])
}

describe('ReviewFacts', () => {
  it('says who asked, how, when, how long it waited and how long it has been running', () => {
    const review = {
      status: 'running',
      kind: 'review_requested',
      requestedBy: 'priya-n',
      requestedAt: ASKED_TODAY,
      startedAt: new Date(2027, 0, 1, 11, 54).toISOString(),
      finishedAt: null,
      commit: 'b71e04d9c2f1aa0e3b5c7d9e1f2a3b4c5d6e7f80',
      model: 'claude-haiku-5-5',
    }

    render(<ReviewFacts title="This review" facts={describeFacts(review, NOW)} />)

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
    expect(facts[2][1]).toBe(formatClock(ASKED_TODAY))
    expect(facts[3][1]).toBe('3 min')
    expect(facts[4][1]).toBe('6 min')
    expect(facts[5][1]).toBe('b71e04d')
    expect(facts[6][1]).toBe('claude-haiku-5-5')
  })

  it('says how long a finished review took and names nobody for a push', () => {
    render(
      <ReviewFacts
        title="This review"
        facts={describeFacts(
          {
            status: 'done',
            kind: 'synchronize',
            requestedBy: null,
            requestedAt: ASKED_TODAY,
            startedAt: new Date(2027, 0, 1, 11, 54).toISOString(),
            finishedAt: new Date(2027, 0, 1, 12, 2).toISOString(),
            commit: 'b71e04d9c2f1aa0e3b5c7d9e1f2a3b4c5d6e7f80',
            model: 'claude-haiku-5-5',
            standards: ['AGENTS.md'],
            stories: [],
            inputTokens: 1000,
            outputTokens: 200,
            cachedInputTokens: 500,
          },
          NOW
        )}
      />
    )

    const facts = factsOf()

    expect(facts.map(([label]) => label)).toEqual([
      'How',
      'Asked at',
      'Waited',
      'Took',
      'Commit',
      'Spec',
      'Standards',
      'Tokens read',
      'Tokens written',
      'Model',
    ])
    expect(facts[0][1]).toBe('New commits')
    expect(facts[3][1]).toBe('8 min')
  })

  it('counts the wait of a review that has not started and gives the day and year of a request from last year', () => {
    render(
      <ReviewFacts
        title="This review"
        facts={describeFacts(
          {
            status: 'queued',
            kind: 'labeled',
            requestedBy: 'priya-n',
            requestedAt: ASKED_LAST_YEAR,
            startedAt: null,
            finishedAt: null,
            commit: null,
            model: null,
          },
          NOW
        )}
      />
    )

    const facts = factsOf()

    expect(facts.map(([label]) => label)).toEqual(['Asked by', 'How', 'Asked at', 'Waiting for'])
    expect(facts[1][1]).toBe('Label')
    expect(facts[2][1]).toContain(formatClock(ASKED_LAST_YEAR))
    expect(facts[2][1]).toContain('2026')
    expect(facts[3][1]).toBe('48 h 0 min')
  })
})
