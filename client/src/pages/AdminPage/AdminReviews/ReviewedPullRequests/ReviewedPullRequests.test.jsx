import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReviewedPullRequests from './ReviewedPullRequests.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')
const NO_ACTIVITY = { running: [], waiting: [] }
const COUNTS = { open: 2, closed: 1, all: 3 }
const REPOS = ['acme/shop', 'acme/web']

function filtersOn(tab, fields = {}) {
  return { tab, page: 1, query: '', repo: '', ...fields }
}

function pullRequest(id, fields) {
  return {
    id,
    repoFullName: 'acme/shop',
    prNumber: 1200 + id,
    title: `Change number ${id}`,
    state: 'open',
    openedAt: '2026-12-31T12:00:00Z',
    mergedAt: null,
    closedAt: null,
    commitsSinceReview: 0,
    hasCommitsSinceReview: false,
    reviewsDone: 1,
    ...fields,
  }
}

function review(id, fields) {
  return { id, status: 'done', reason: null, approved: false, requestedAt: null, finishedAt: null, ...fields }
}

function listWith(pullRequests, fields = {}) {
  return { pullRequests, counts: COUNTS, total: pullRequests.length, page: 1, pageSize: 20, repos: REPOS, ...fields }
}

function rowOf(name) {
  return screen.getByRole('link', { name }).closest('tr')
}

describe('ReviewedPullRequests', () => {
  it('shows each pull request with its link, where it is and the state of its review', () => {
    const pullRequests = [
      pullRequest(1, { review: review(31, { status: 'running' }) }),
      pullRequest(2, { review: review(32, { status: 'queued' }) }),
      pullRequest(3, {
        state: 'merged',
        mergedAt: '2027-01-01T09:00:00Z',
        reviewsDone: 2,
        commitsSinceReview: 3,
        hasCommitsSinceReview: true,
        review: review(33, { approved: true, finishedAt: '2027-01-01T08:00:00Z' }),
      }),
      pullRequest(4, { review: review(34, { finishedAt: '2027-01-01T11:00:00Z' }) }),
      pullRequest(5, {
        review: review(35, { status: 'failed', reason: 'github_unavailable', finishedAt: '2027-01-01T11:20:00Z' }),
      }),
      pullRequest(6, {
        state: 'closed',
        closedAt: '2027-01-01T11:30:00Z',
        review: review(36, { status: 'cancelled', reason: 'pr_closed', finishedAt: '2027-01-01T11:30:00Z' }),
      }),
    ]
    const activity = {
      running: [
        { reviewId: 31, kind: 'review_requested', step: 'checking', checksDone: 2, checksTotal: 5, passesDone: 9 },
      ],
      waiting: [{ reviewId: 32, position: 1, startsAt: '2027-01-01T11:58:00Z' }],
    }

    render(
      <ReviewedPullRequests
        list={listWith(pullRequests)}
        activity={activity}
        now={NOW}
        filters={filtersOn('all')}
        shownTab="all"
        search=""
        isFiltered={false}
        isUpdating={false}
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByRole('link', { name: 'Change number 1' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1201'
    )
    expect(rowOf('Change number 1')).toHaveTextContent('acme/shop#1201opened yesterday')
    expect(rowOf('Change number 1')).toHaveTextContent('Reviewing2 of 5 findings checked')
    expect(rowOf('Change number 2')).toHaveTextContent('QueuedNext in line')
    expect(rowOf('Change number 3')).toHaveTextContent('acme/shop#1203merged 3 h ago')
    expect(rowOf('Change number 3')).toHaveTextContent('Approved4 h ago, 2 reviews, 3 commits since')
    expect(rowOf('Change number 4')).toHaveTextContent('Reviewed1 h ago')
    expect(rowOf('Change number 5')).toHaveTextContent('Failed40 min agoGitHub did not answer')
    expect(rowOf('Change number 6')).toHaveTextContent('acme/shop#1206closed 30 min ago')
    expect(rowOf('Change number 6')).toHaveTextContent('Cancelled30 min agoThe pull request was closed before its turn')
  })

  it('shows the count of every tab and reports the tab that was picked', async () => {
    const onSelectTab = vi.fn()

    render(
      <ReviewedPullRequests
        list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })])}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('open')}
        shownTab="open"
        search=""
        isFiltered={false}
        isUpdating={false}
        onSelectTab={onSelectTab}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    const tabs = screen.getByRole('group', { name: 'Which pull requests' })

    expect(within(tabs).getByRole('button', { name: 'Open 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(tabs).getByRole('button', { name: 'All 3' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(within(tabs).getByRole('button', { name: 'Merged and closed 1' }))

    expect(onSelectTab).toHaveBeenCalledTimes(1)
    expect(onSelectTab).toHaveBeenCalledWith('closed')
  })

  it('keeps the current rows on screen, marked as busy and without paging, while another tab or page loads', () => {
    render(
      <ReviewedPullRequests
        list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })], {
          total: 45,
          page: 2,
        })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('closed')}
        shownTab="closed"
        search=""
        isFiltered={false}
        isUpdating
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByRole('table').closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('link', { name: 'Change number 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('moves to the next page', async () => {
    const onPage = vi.fn()
    const pullRequests = [pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })]

    render(
      <ReviewedPullRequests
        list={listWith(pullRequests, { total: 45 })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('open')}
        shownTab="open"
        search=""
        isFiltered={false}
        isUpdating={false}
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={onPage}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(onPage).toHaveBeenCalledTimes(1)
    expect(onPage).toHaveBeenCalledWith(2)
  })

  it('says when the tab has no pull request', () => {
    render(
      <ReviewedPullRequests
        list={listWith([], { counts: { open: 0, closed: 4, all: 4 } })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('open')}
        shownTab="open"
        search=""
        isFiltered={false}
        isUpdating={false}
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByText('No open pull request has been reviewed.')).toBeInTheDocument()
  })

  it('keeps the empty sentence of the tab still shown while the picked one loads', () => {
    render(
      <ReviewedPullRequests
        list={listWith([], { counts: { open: 0, closed: 4, all: 4 } })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('closed')}
        shownTab="open"
        search=""
        isFiltered={false}
        isUpdating
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByText('No open pull request has been reviewed.')).toBeInTheDocument()
    expect(screen.queryByText('No reviewed pull request has been merged or closed yet.')).not.toBeInTheDocument()
  })

  it('explains how to get a first review when there are none at all', () => {
    render(
      <ReviewedPullRequests
        list={listWith([], { counts: { open: 0, closed: 0, all: 0 } })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('open')}
        shownTab="open"
        search=""
        isFiltered={false}
        isUpdating={false}
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'No reviews yet' })).toBeInTheDocument()
    expect(
      screen.getByText('Request a review from the Soporti user on any pull request, or mention it in a comment.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Which pull requests' })).not.toBeInTheDocument()
  })

  it('says nothing matches the search, and keeps the filters on screen, when no row matches', () => {
    render(
      <ReviewedPullRequests
        list={listWith([], { counts: { open: 0, closed: 0, all: 0 } })}
        activity={NO_ACTIVITY}
        now={NOW}
        filters={filtersOn('open', { query: 'nothing like this' })}
        shownTab="open"
        search="nothing like this"
        isUpdating={false}
        isFiltered
        onSelectTab={vi.fn()}
        onSearch={vi.fn()}
        onSelectRepo={vi.fn()}
        onPage={vi.fn()}
      />
    )

    expect(screen.getByText('No pull request matches. Try another word or clear the filters.')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search pull requests' })).toHaveValue('nothing like this')
    expect(screen.queryByRole('heading', { name: 'No reviews yet' })).not.toBeInTheDocument()
  })
})
