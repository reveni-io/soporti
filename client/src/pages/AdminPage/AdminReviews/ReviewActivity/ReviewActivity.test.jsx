import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReviewActivity from './ReviewActivity.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')
const RESTART_TEXT_RE = /^Started again at \d{1,2}:\d{2}.*, after an update of Soporti\. Nothing was lost\.$/

const RUNNING_REVIEW = {
  jobId: 7,
  reviewId: 40,
  kind: 'review_requested',
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Refund the shipping cost on partial returns',
  requestedBy: 'jun-park',
  restarts: 0,
  startedAt: '2027-01-01T11:54:00Z',
  step: 'finding',
  passesDone: 6,
  passesTotal: 49,
  checksDone: 0,
  checksTotal: 0,
  changedFiles: 42,
}

const QUESTION = {
  jobId: 8,
  reviewId: null,
  kind: 'mention',
  repoFullName: 'acme/shop',
  prNumber: 1290,
  title: 'Add a carrier for the islands',
  requestedBy: 'ana-lopez',
  restarts: 0,
  startedAt: '2027-01-01T11:59:00Z',
  step: null,
  passesDone: 0,
  passesTotal: 0,
  checksDone: null,
  checksTotal: null,
  changedFiles: null,
}

const WAITING = [
  {
    jobId: 9,
    reviewId: 41,
    kind: 'synchronize',
    repoFullName: 'acme/shop',
    prNumber: 1291,
    title: 'Translate the return portal',
    requestedBy: null,
    restarts: 0,
    position: 1,
    requestedAt: '2027-01-01T11:58:00Z',
    startsAt: '2027-01-01T11:58:00Z',
  },
  {
    jobId: 10,
    reviewId: 42,
    kind: 'synchronize',
    repoFullName: 'acme/web',
    prNumber: 88,
    title: 'Bump the checkout SDK',
    requestedBy: null,
    restarts: 0,
    position: 2,
    requestedAt: '2027-01-01T11:59:00Z',
    startsAt: '2027-01-01T12:01:30Z',
  },
]

function activityWith(fields) {
  return { concurrency: 1, running: [], waiting: [], lastFinishedAt: null, ...fields }
}

describe('ReviewActivity', () => {
  it('shows what is being reviewed, its step in words and how long it has been running', () => {
    render(<ReviewActivity activity={activityWith({ running: [RUNNING_REVIEW] })} now={NOW} />)

    expect(screen.getByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Refund the shipping cost on partial returns' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1284'
    )
    expect(screen.getByText('acme/shop#1284')).toBeInTheDocument()
    expect(screen.getByText('42 files')).toBeInTheDocument()
    expect(screen.getByText('asked by jun-park')).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: 'Third of five steps. Looking for problems, 6 of 49 passes done' })
    ).toBeInTheDocument()
    expect(screen.getByText('Looking for problems, 6 of 49 passes done')).toBeInTheDocument()
    expect(screen.getByText('6 min')).toBeInTheDocument()
  })

  it('says a review started again after an update of Soporti', () => {
    const restarted = { ...RUNNING_REVIEW, restarts: 1 }

    render(<ReviewActivity activity={activityWith({ running: [restarted] })} now={NOW} />)

    expect(screen.getByText(RESTART_TEXT_RE)).toBeInTheDocument()
  })

  it('shows an answer to a question as such, without steps, and says it takes a place', () => {
    render(<ReviewActivity activity={activityWith({ running: [QUESTION] })} now={NOW} />)

    expect(screen.getByRole('heading', { name: 'Answering a question' })).toBeInTheDocument()
    expect(screen.getByText('Question')).toBeInTheDocument()
    expect(screen.getByText('asked by ana-lopez')).toBeInTheDocument()
    expect(screen.getByText('It takes the only place while it runs.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('keeps the review heading when a review and a question run together', () => {
    render(
      <ReviewActivity activity={activityWith({ concurrency: 2, running: [RUNNING_REVIEW, QUESTION] })} now={NOW} />
    )

    expect(screen.getByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
    expect(screen.getByText('It takes one of the 2 places while it runs.')).toBeInTheDocument()
  })

  it('lists who is waiting in the order they will run, with a push that waits for more pushes', () => {
    render(<ReviewActivity activity={activityWith({ running: [RUNNING_REVIEW], waiting: WAITING })} now={NOW} />)

    const rows = within(screen.getByRole('list', { name: 'Waiting' })).getAllByRole('listitem')

    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('1Translate the return portalacme/shop#1291asked 2 min ago')
    expect(rows[1]).toHaveTextContent('2Bump the checkout SDKacme/web#88starts in 1 min')
  })

  it('says when nothing is running or waiting, and when the last review finished', () => {
    render(<ReviewActivity activity={activityWith({ lastFinishedAt: '2027-01-01T11:48:00Z' })} now={NOW} />)

    expect(screen.getByText('Nothing to review.')).toBeInTheDocument()
    expect(screen.getByText('The last one finished 12 min ago.', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Nobody is waiting.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens and closes the waiting list from its toggle', async () => {
    render(<ReviewActivity activity={activityWith({ waiting: WAITING })} now={NOW} />)

    const toggle = screen.getByRole('button', { name: '2 waiting' })

    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(document.getElementById(toggle.getAttribute('aria-controls'))).getByRole('list', { name: 'Waiting' })
    ).toBeInTheDocument()

    await userEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })
})
