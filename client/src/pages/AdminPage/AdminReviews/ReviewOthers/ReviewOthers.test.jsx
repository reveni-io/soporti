import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewOthers from './ReviewOthers.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')

function byFullText(text) {
  return (_, element) => {
    const isMatch = element.textContent === text

    return isMatch && [...element.children].every(child => child.textContent !== text)
  }
}

function rowsOf(name) {
  return within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map(row => row.textContent)
}

describe('ReviewOthers', () => {
  it('lists what waits in its order, with how long each has waited or when a push starts', () => {
    const activity = {
      concurrency: 1,
      running: [{ jobId: 1, reviewId: 40, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 }],
      waiting: [
        {
          jobId: 3,
          reviewId: 42,
          position: 1,
          repoFullName: 'acme/ui',
          prNumber: 348,
          requestedAt: '2027-01-01T11:58:00Z',
          startsAt: '2027-01-01T11:58:00Z',
        },
        {
          jobId: 4,
          reviewId: null,
          position: 2,
          repoFullName: 'acme/billing',
          prNumber: 207,
          requestedAt: '2027-01-01T11:59:00Z',
          startsAt: '2027-01-01T12:01:30Z',
        },
      ],
    }

    render(<ReviewOthers review={{ id: 40, status: 'running' }} activity={activity} now={NOW} />)

    expect(screen.getByRole('heading', { name: '2 more waiting' })).toBeInTheDocument()
    expect(screen.getByText('Soporti reviews one pull request at a time.')).toBeInTheDocument()
    expect(rowsOf('2 more waiting')).toEqual(['1acme/ui#3482 min', '2acme/billing#207starts in 1 min'])
  })

  it('names the other review that runs beside this one', () => {
    const activity = {
      concurrency: 2,
      running: [
        { jobId: 1, reviewId: 40, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 },
        { jobId: 2, reviewId: 41, kind: 'labeled', repoFullName: 'acme/shop', prNumber: 1290 },
      ],
      waiting: [
        {
          jobId: 3,
          reviewId: 42,
          position: 1,
          repoFullName: 'acme/ui',
          prNumber: 348,
          requestedAt: '2027-01-01T11:58:00Z',
        },
      ],
    }

    render(<ReviewOthers review={{ id: 40, status: 'running' }} activity={activity} now={NOW} />)

    expect(
      screen.getByText(byFullText('Soporti reviews two pull requests at a time. The other one is acme/shop#1290.'))
    ).toBeInTheDocument()
  })

  it('tells a question being answered apart from a review', () => {
    const activity = {
      concurrency: 2,
      running: [
        { jobId: 1, reviewId: 40, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 },
        { jobId: 2, reviewId: null, kind: 'mention', repoFullName: 'acme/shop', prNumber: 1290 },
      ],
      waiting: [
        {
          jobId: 3,
          reviewId: 42,
          position: 1,
          repoFullName: 'acme/ui',
          prNumber: 348,
          requestedAt: '2027-01-01T11:58:00Z',
        },
      ],
    }

    render(<ReviewOthers review={{ id: 40, status: 'running' }} activity={activity} now={NOW} />)

    expect(
      screen.getByText(
        byFullText('Soporti reviews two pull requests at a time. The other one is a question on acme/shop#1290.')
      )
    ).toBeInTheDocument()
  })

  it('names what runs now when this review is still waiting, and leaves it out of the line', () => {
    const activity = {
      concurrency: 2,
      running: [
        { jobId: 1, reviewId: 39, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 },
        { jobId: 2, reviewId: null, kind: 'mention', repoFullName: 'acme/shop', prNumber: 1290 },
      ],
      waiting: [
        {
          jobId: 3,
          reviewId: 40,
          position: 1,
          repoFullName: 'acme/ui',
          prNumber: 348,
          requestedAt: '2027-01-01T11:58:00Z',
        },
        {
          jobId: 5,
          reviewId: 44,
          position: 2,
          repoFullName: 'acme/ui',
          prNumber: 350,
          requestedAt: '2027-01-01T11:58:00Z',
        },
      ],
    }

    render(<ReviewOthers review={{ id: 40, status: 'queued' }} activity={activity} now={NOW} />)

    expect(
      screen.getByText(
        byFullText(
          'Soporti reviews two pull requests at a time. Now it is working on acme/orders#512 and a question on acme/shop#1290.'
        )
      )
    ).toBeInTheDocument()
    expect(rowsOf('1 more waiting')).toEqual(['2acme/ui#3502 min'])
  })

  it('shows nothing when no other pull request waits', () => {
    const activity = {
      concurrency: 1,
      running: [{ jobId: 1, reviewId: 40, kind: 'review_requested', repoFullName: 'acme/orders', prNumber: 512 }],
      waiting: [],
    }

    const { container } = render(<ReviewOthers review={{ id: 40, status: 'running' }} activity={activity} now={NOW} />)

    expect(container).toBeEmptyDOMElement()
  })
})
