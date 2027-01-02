import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { formatClock } from '../review-time.js'
import PullRequestReviews from './PullRequestReviews.jsx'

const NOW = new Date(2027, 0, 2, 14)
const FINISHED_AT = new Date(2027, 0, 2, 13, 17)
const PULL_REQUEST = { repoFullName: 'acme/shop', prNumber: 1284, hasCommitsSinceReview: false, commitsSinceReview: 0 }

function review(fields) {
  return {
    id: 41,
    status: 'done',
    kind: 'mention_command',
    requestedBy: 'marcus-w',
    requestedAt: new Date(2027, 0, 2, 13, 10),
    startedAt: new Date(2027, 0, 2, 13, 12),
    finishedAt: FINISHED_AT,
    commit: '8c1f2ab94e0d',
    approved: false,
    recovered: false,
    found: 1,
    checkedFixes: 1,
    ...fields,
  }
}

describe('PullRequestReviews', () => {
  it('lists the reviews from the newest, each with its place, commit, result and who asked', () => {
    render(
      <MemoryRouter>
        <PullRequestReviews
          pullRequest={PULL_REQUEST}
          reviews={[review({}), review({ id: 40, found: 4, checkedFixes: 0, kind: 'review_requested' })]}
          now={NOW}
        />
      </MemoryRouter>
    )

    const rounds = within(screen.getByRole('list')).getAllByRole('listitem')

    expect(screen.getByRole('heading', { level: 2, name: 'Reviews' })).toBeInTheDocument()
    expect(rounds.map(round => round.textContent)).toEqual([
      `Second reviewToday at ${formatClock(FINISHED_AT)}, on 8c1f2ab1 new finding, 1 checked as fixedAsked by marcus-w with a mention. Waited 2 min, took 5 min.`,
      `First reviewToday at ${formatClock(FINISHED_AT)}, on 8c1f2ab4 findingsAsked by marcus-w with a review request. Waited 2 min, took 5 min.`,
    ])
    expect(screen.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Second review', '/admin/reviews/41'],
      ['First review', '/admin/reviews/40'],
    ])
  })

  it('puts the commits that came after the last review first', () => {
    render(
      <MemoryRouter>
        <PullRequestReviews
          pullRequest={{ ...PULL_REQUEST, hasCommitsSinceReview: true, commitsSinceReview: null }}
          reviews={[review({})]}
          now={NOW}
        />
      </MemoryRouter>
    )

    expect(within(screen.getByRole('list')).getAllByRole('listitem')[0]).toHaveTextContent(
      'Force-pushed since the last review'
    )
  })

  it('says a review was recovered from github and leaves out what it never kept', () => {
    render(
      <MemoryRouter>
        <PullRequestReviews
          pullRequest={PULL_REQUEST}
          reviews={[review({ recovered: true, requestedBy: null, kind: null, startedAt: null })]}
          now={NOW}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('listitem')).toHaveTextContent(
      `First reviewToday at ${formatClock(FINISHED_AT)}, on 8c1f2ab1 finding, 1 checked as fixedRecovered from GitHub.`
    )
  })

  it('draws nothing without a review', () => {
    const { container } = render(
      <MemoryRouter>
        <PullRequestReviews pullRequest={PULL_REQUEST} reviews={[]} now={NOW} />
      </MemoryRouter>
    )

    expect(container).toBeEmptyDOMElement()
  })
})
