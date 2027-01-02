import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import ReviewActivity from './ReviewActivity.jsx'
import { runningReviewFixture } from '../__fixtures__/review-activity.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const RESTART_TEXT_RE = /^Started again at \d{1,2}:\d{2}.*, after an update of Soporti\. Nothing was lost\.$/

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

const QUESTION_WAITING = {
  jobId: 11,
  reviewId: null,
  kind: 'mention',
  repoFullName: 'acme/web',
  prNumber: 90,
  title: 'Why is the banner cached?',
  requestedBy: 'ana-lopez',
  restarts: 0,
  position: 3,
  requestedAt: '2027-01-01T11:59:30Z',
  startsAt: '2027-01-01T11:59:30Z',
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
    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ running: [runningReviewFixture] })} now={NOW} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Refund the shipping cost on partial returns' })).toHaveAttribute(
      'href',
      generatePath(ROUTES.ADMIN_REVIEW, { reviewId: '40' })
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
    const restarted = { ...runningReviewFixture, restarts: 1 }

    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ running: [restarted] })} now={NOW} />
      </MemoryRouter>
    )

    expect(screen.getByText(RESTART_TEXT_RE)).toBeInTheDocument()
  })

  it('shows an answer to a question as such, without steps, and says it takes a place', () => {
    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ running: [QUESTION] })} now={NOW} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Answering a question' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: QUESTION.title })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1290'
    )
    expect(screen.getAllByText('Answering a question')).toHaveLength(1)
    expect(screen.getByText('asked by ana-lopez')).toBeInTheDocument()
    expect(screen.getByText('It takes the only place while it runs.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('keeps the review heading when a review and a question run together, and names the question as one', () => {
    render(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({ concurrency: 2, running: [runningReviewFixture, QUESTION] })}
          now={NOW}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
    expect(screen.getByText('Answering a question')).toBeInTheDocument()
    expect(screen.getByText('It takes one of the 2 places while it runs.')).toBeInTheDocument()
  })

  it('lists who is waiting in the order they will run, with a push that waits for more pushes', () => {
    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ running: [runningReviewFixture], waiting: WAITING })} now={NOW} />
      </MemoryRouter>
    )

    const rows = within(screen.getByRole('list', { name: 'Waiting' })).getAllByRole('listitem')

    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('1Translate the return portalacme/shop#1291asked 2 min ago')
    expect(rows[1]).toHaveTextContent('2Bump the checkout SDKacme/web#88starts in 1 min')
  })

  it('names who asked for a waiting review', () => {
    const asked = { ...WAITING[0], requestedBy: 'lee-chen' }

    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ running: [runningReviewFixture], waiting: [asked] })} now={NOW} />
      </MemoryRouter>
    )

    const row = within(screen.getByRole('list', { name: 'Waiting' })).getByRole('listitem')

    expect(row).toHaveTextContent('acme/shop#1291asked by lee-chen 2 min ago')
  })

  it('says when nothing is running or waiting, and when the last review finished', () => {
    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ lastFinishedAt: '2027-01-01T11:48:00Z' })} now={NOW} />
      </MemoryRouter>
    )

    expect(screen.getByText('Nothing to review.')).toBeInTheDocument()
    expect(screen.getByText('The last one finished 12 min ago.', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Nobody is waiting.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens and closes the waiting list from its toggle', async () => {
    render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({ waiting: WAITING })} now={NOW} />
      </MemoryRouter>
    )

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

  it('offers to cancel each running review, but not an answer to a question', async () => {
    const onCancel = vi.fn()

    render(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({ running: [runningReviewFixture, QUESTION] })}
          now={NOW}
          onCancel={onCancel}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Cancel the review of acme/shop#1284' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledWith(runningReviewFixture)
    expect(screen.getAllByRole('button', { name: /^Cancel the review of/ })).toHaveLength(1)
  })

  it('does not let a review be cancelled once it is posting on GitHub', () => {
    render(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({ running: [{ ...runningReviewFixture, step: 'posting' }] })}
          now={NOW}
          onCancel={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: 'Cancel the review of acme/shop#1284' })).toBeDisabled()
  })

  it('offers to review a waiting review next, except the first one and questions, and names who moved one up', async () => {
    const onMoveUp = vi.fn()
    const movedUp = { ...WAITING[0], movedUpBy: 'Ada Lovelace' }

    render(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({ waiting: [movedUp, WAITING[1], QUESTION_WAITING] })}
          now={NOW}
          onMoveUp={onMoveUp}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Review acme/web#88 next' }))

    expect(onMoveUp).toHaveBeenCalledTimes(1)
    expect(onMoveUp).toHaveBeenCalledWith(WAITING[1])
    expect(screen.getAllByRole('button', { name: /^Review .* next$/ })).toHaveLength(1)
    expect(screen.getByText('moved up by Ada Lovelace')).toBeInTheDocument()
  })

  it('blocks every action while one is being sent', () => {
    render(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({ running: [runningReviewFixture], waiting: WAITING })}
          now={NOW}
          isSending
          onCancel={vi.fn()}
          onMoveUp={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: 'Cancel the review of acme/shop#1284' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Review acme/web#88 next' })).toBeDisabled()
  })

  it('announces what the last action did and takes the focus to it', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ReviewActivity activity={activityWith({})} now={NOW} notice={null} />
      </MemoryRouter>
    )

    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    rerender(
      <MemoryRouter>
        <ReviewActivity
          activity={activityWith({})}
          now={NOW}
          notice={{ text: 'acme/shop#1284 was cancelled. Nothing was posted.', isError: false }}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('status')).toHaveTextContent('acme/shop#1284 was cancelled. Nothing was posted.')
    expect(screen.getByRole('status')).toHaveFocus()
  })
})
