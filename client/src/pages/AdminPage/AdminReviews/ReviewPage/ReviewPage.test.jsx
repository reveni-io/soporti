import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import { idleReviewActivityFixture } from '../__fixtures__/review-activity.js'
import ReviewPage from './ReviewPage.jsx'

const SERVER_NOW = '2027-01-01T12:00:00.000Z'
const POLL_INTERVAL_MS = 5000
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const REVIEW_PATH = '/api/admin/reviews/40'
const TOKEN = 'tok'

const REVIEW = {
  id: 40,
  status: 'running',
  reason: null,
  kind: 'review_requested',
  requestedBy: 'jun-park',
  requestedAt: '2027-01-01T11:51:00Z',
  startedAt: '2027-01-01T11:54:00Z',
  finishedAt: null,
  restarts: 0,
  step: 'finding',
  steps: [],
  passes: [
    {
      lens: 'security',
      part: null,
      parts: null,
      paths: null,
      status: 'running',
      startedAt: '2027-01-01T11:54:55Z',
      durationMs: null,
      proposed: null,
    },
  ],
  checksDone: 0,
  checksTotal: 0,
  commit: 'b71e04d',
  model: 'claude-haiku-5-5',
  approved: null,
  reviewUrl: null,
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Refund the shipping cost on partial returns',
  changedFiles: 42,
  additions: 1860,
  deletions: 420,
}

const ACTIVITY = { now: SERVER_NOW, ...idleReviewActivityFixture }

function reviewPath(reviewId) {
  return generatePath(ROUTES.ADMIN_REVIEW, { reviewId })
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function routeFetch(review, activity = ACTIVITY) {
  return vi.fn(async url => {
    if (url.includes(ACTIVITY_PATH)) return respond(activity)

    return review()
  })
}

function reviewCalls() {
  return global.fetch.mock.calls.filter(([url]) => !url.includes(ACTIVITY_PATH))
}

function advance(ms) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ReviewPage', () => {
  it('loads the review and what runs with the token, and names the pull request', async () => {
    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: REVIEW }))

    const onLabel = vi.fn()

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={onLabel} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: REVIEW.title })).toBeInTheDocument()
    expect(screen.getByText('42 files, +1,860 −420')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1284'
    )

    await vi.waitFor(() => expect(onLabel).toHaveBeenLastCalledWith('acme/shop#1284'))

    expect(onLabel).toHaveBeenCalledTimes(2)
    expect(onLabel).toHaveBeenNthCalledWith(1, null)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(reviewCalls()[0][0]).toContain(REVIEW_PATH)
    expect(global.fetch.mock.calls.every(([, options]) => options.headers.Authorization === `Bearer ${TOKEN}`)).toBe(
      true
    )
  })

  it('counts how long a pass runs from the clock of the server, not the one of the browser', async () => {
    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: REVIEW }))

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Running, 5 min 5 s')).toBeInTheDocument()
  })

  it('shows the facts of the review beside its passes, and what else waits while it runs', async () => {
    const waiting = [
      {
        jobId: 3,
        reviewId: 42,
        position: 1,
        repoFullName: 'acme/ui',
        prNumber: 348,
        requestedAt: SERVER_NOW,
        startsAt: SERVER_NOW,
      },
    ]

    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: REVIEW }), { ...ACTIVITY, waiting })

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('region', { name: 'This review' })).toHaveTextContent('Asked byjun-park')
    expect(screen.getByRole('region', { name: '1 more waiting' })).toHaveTextContent('acme/ui#348')
  })

  it('leaves out what else waits once the review has finished', async () => {
    const waiting = [
      {
        jobId: 3,
        reviewId: 42,
        position: 1,
        repoFullName: 'acme/ui',
        prNumber: 348,
        requestedAt: SERVER_NOW,
        startsAt: SERVER_NOW,
      },
    ]
    const done = { ...REVIEW, status: 'done', finishedAt: SERVER_NOW }

    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: done }), { ...ACTIVITY, waiting })

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('region', { name: 'This review' })).toHaveTextContent('Took6 min')
    expect(screen.queryByRole('region', { name: '1 more waiting' })).not.toBeInTheDocument()
  })

  it('shows a review recovered from github without an empty way of asking, and says its passes were not recorded', async () => {
    const recovered = {
      ...REVIEW,
      status: 'done',
      kind: null,
      requestedBy: null,
      startedAt: null,
      finishedAt: '2026-12-10T09:30:00Z',
      requestedAt: '2026-12-10T09:30:00Z',
      step: null,
      passes: [],
      model: null,
      approved: true,
      reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-301',
    }

    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: recovered }))

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    const facts = await screen.findByRole('region', { name: 'This review' })

    expect(facts).toHaveTextContent('Commitb71e04d')
    expect(facts).not.toHaveTextContent('How')
    expect(facts).not.toHaveTextContent('Asked by')
    expect(screen.getByText('No passes were recorded for this review.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the review on GitHub' })).toHaveAttribute('href', recovered.reviewUrl)
  })

  it('polls while the review runs, then says it finished, links to it and stops', async () => {
    vi.useFakeTimers()

    const done = {
      ...REVIEW,
      status: 'done',
      finishedAt: SERVER_NOW,
      approved: true,
      reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-1',
    }
    const reviews = [REVIEW, done]

    global.fetch = routeFetch(() => {
      return respond({ now: SERVER_NOW, review: reviews.length > 1 ? reviews.shift() : reviews[0] })
    })

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await advance(0)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.getByRole('status')).toHaveTextContent('Finished just now. It approved the pull request.')
    expect(screen.getByRole('link', { name: 'See the review on GitHub' })).toHaveAttribute('href', done.reviewUrl)

    await advance(POLL_INTERVAL_MS * 3)

    expect(reviewCalls()).toHaveLength(2)
  })

  it('has its own state for a review that does not exist, and does not poll it', async () => {
    vi.useFakeTimers()

    global.fetch = routeFetch(() => respond({ error: 'Review not found.' }, 404))

    const onLabel = vi.fn()

    render(
      <MemoryRouter initialEntries={[reviewPath('999')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={onLabel} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await advance(0)

    expect(screen.getByRole('heading', { name: 'There is no such review' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to PR reviews' })).toHaveAttribute('href', ROUTES.ADMIN_REVIEWS)
    expect(onLabel).toHaveBeenLastCalledWith('Review not found')
    expect(onLabel).toHaveBeenCalledTimes(2)
    expect(onLabel).toHaveBeenNthCalledWith(1, null)

    await advance(POLL_INTERVAL_MS * 2)

    expect(reviewCalls()).toHaveLength(1)
  })

  it('logs out when the session expired', async () => {
    global.fetch = routeFetch(() => respond({ error: 'Unauthorized.' }, 401))

    const onLogout = vi.fn()

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={onLogout} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('shows the error when the first load fails', async () => {
    global.fetch = routeFetch(() => respond({ error: 'Failed to load the review.' }, 500))

    render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load the review.')).toBeInTheDocument()
  })
})
