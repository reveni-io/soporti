import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewOthers from './ReviewOthers.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')

const REVIEW = { id: 40, status: 'running' }

const WAITING = [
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
]

function activityWith(fields) {
  return {
    concurrency: 1,
    running: [{ jobId: 1, reviewId: 40, repoFullName: 'acme/orders', prNumber: 512 }],
    waiting: WAITING,
    ...fields,
  }
}

function rowsOf() {
  return within(screen.getByRole('list', { name: '2 more waiting' }))
    .getAllByRole('listitem')
    .map(row => row.textContent)
}

describe('ReviewOthers', () => {
  it('lists what waits in its order, with how long each has waited or when a push starts', () => {
    render(<ReviewOthers review={REVIEW} activity={activityWith()} now={NOW} />)

    expect(screen.getByRole('heading', { name: '2 more waiting' })).toBeInTheDocument()
    expect(screen.getByText('Soporti reviews one pull request at a time.')).toBeInTheDocument()
    expect(rowsOf()).toEqual(['1acme/ui#3482 min', '2acme/billing#207starts in 1 min'])
  })

  it('names the other review that runs beside this one', () => {
    const running = [...activityWith().running, { jobId: 2, reviewId: 41, repoFullName: 'acme/shop', prNumber: 1290 }]

    render(<ReviewOthers review={REVIEW} activity={activityWith({ concurrency: 2, running })} now={NOW} />)

    expect(screen.getByRole('heading', { name: '2 more waiting' }).nextElementSibling).toHaveTextContent(
      'Soporti reviews two pull requests at a time. The other one is acme/shop#1290.'
    )
  })

  it('names what runs now when this review is still waiting, and leaves it out of the line', () => {
    const waiting = [
      { ...WAITING[0], reviewId: 40 },
      ...WAITING.slice(1),
      { ...WAITING[0], jobId: 5, reviewId: 44, position: 3, prNumber: 350 },
    ]

    render(
      <ReviewOthers
        review={{ id: 40, status: 'queued' }}
        activity={activityWith({
          running: [{ jobId: 1, reviewId: 39, repoFullName: 'acme/orders', prNumber: 512 }],
          waiting,
        })}
        now={NOW}
      />
    )

    expect(screen.getByRole('heading', { name: '2 more waiting' }).nextElementSibling).toHaveTextContent(
      'Soporti reviews one pull request at a time. Now it is reviewing acme/orders#512.'
    )
    expect(rowsOf()).toEqual(['2acme/billing#207starts in 1 min', '3acme/ui#3502 min'])
  })

  it('shows nothing when no other pull request waits', () => {
    const { container } = render(<ReviewOthers review={REVIEW} activity={activityWith({ waiting: [] })} now={NOW} />)

    expect(container).toBeEmptyDOMElement()
  })
})
