import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  inputTokens: 0,
  outputTokens: 0,
  cachedInputTokens: 0,
  standards: [],
  stories: [],
  langfuseUrl: null,
}

const ACTIVITY = { now: SERVER_NOW, ...idleReviewActivityFixture }
const CANCEL_PATH = '/api/admin/reviews/40/cancel'
const CANCELLED = {
  ...REVIEW,
  status: 'cancelled',
  reason: 'by_admin',
  cancelledBy: 'Ada Lovelace',
  finishedAt: '2027-01-01T11:59:30Z',
}

const RESULT = {
  isKept: true,
  isRecovered: false,
  proposed: 3,
  inDiff: 1,
  nits: 1,
  outside: 0,
  inBody: 0,
  cut: 0,
  discarded: [
    {
      id: 7,
      title: 'The list items have no key',
      path: 'src/cart/CartDrawer.jsx',
      line: 61,
      lens: 'security',
      reason: 'rejected',
      explanation: 'The key is set in CartItem, two lines below.',
      inFavour: 0,
      voters: 3,
    },
  ],
  unchecked: [],
}
const DONE = {
  ...REVIEW,
  status: 'done',
  finishedAt: SERVER_NOW,
  approved: false,
  reviewUrl: 'https://github.com/acme/shop/pull/1284#pullrequestreview-1',
  passes: [{ ...REVIEW.passes[0], status: 'completed', durationMs: 58_000, proposed: 3, posted: 2 }],
  result: RESULT,
}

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
      result: { isKept: false, isRecovered: true },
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
    expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Where the/ })).not.toBeInTheDocument()
    expect(
      screen.getByText(
        'This review was recovered from GitHub, which only shows what it posted, so Soporti does not know what it discarded.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'From proposed to posted' })).not.toBeInTheDocument()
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

  it('turns into what the review did once it finishes, without a reload', async () => {
    vi.useFakeTimers()

    const reviews = [REVIEW, DONE]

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

    expect(screen.queryByRole('region', { name: 'From proposed to posted' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '0 of 1 passes done' })).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.getByRole('region', { name: 'From proposed to posted' })).toHaveTextContent('Proposed3by 1 pass')
    expect(screen.getByRole('table', { name: 'Discarded before posting' })).toHaveTextContent(
      'The key is set in CartItem, two lines below.'
    )
    expect(screen.getByRole('table', { name: 'Passes' })).toHaveTextContent('58 s')
  })

  it('tells where the time of a finished review went in place of its steps, and what it read and wrote', async () => {
    const steps = [
      { name: 'code', startedAt: '2027-01-01T11:54:00Z', durationMs: 14_000 },
      { name: 'finding', startedAt: '2027-01-01T11:54:14Z', durationMs: 310_000 },
    ]
    const done = { ...DONE, steps, inputTokens: 2_100_000, cachedInputTokens: 1_848_000, outputTokens: 38_000 }

    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: done }))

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

    expect(await screen.findByRole('region', { name: 'Where the 6 min went' })).toHaveTextContent(
      'Getting the code14 sLooking for problems5 min 10 s'
    )
    expect(screen.getByRole('region', { name: 'This review' })).toHaveTextContent('Tokens read2.1 M, 88% cached')
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument()
  })

  it.each([
    ['links to', 'https://cloud.langfuse.com/project/p1/sessions/acme%2Fshop%231284'],
    ['has no link to', null],
  ])('%s the Langfuse session of the review when Soporti could or could not build it', async (_label, langfuseUrl) => {
    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: { ...DONE, langfuseUrl } }))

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

    expect(await screen.findByRole('link', { name: 'Open on GitHub' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'From proposed to posted' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open in Langfuse' })?.getAttribute('href') ?? null).toBe(langfuseUrl)
  })

  it('shows where a failed review stopped and why, without the totals of a finished one', async () => {
    const failed = {
      ...REVIEW,
      status: 'failed',
      step: 'checking',
      reason: 'model_unavailable',
      finishedAt: SERVER_NOW,
      passes: [{ ...REVIEW.passes[0], status: 'completed', durationMs: 58_000, proposed: 3 }],
      result: null,
    }

    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: failed }))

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

    expect(await screen.findByRole('status')).toHaveTextContent('Failed just now. The model did not answer.')
    expect(within(screen.getByRole('list', { name: 'Steps' })).getByText('Checking the findings')).toHaveAttribute(
      'aria-current',
      'step'
    )
    expect(screen.getByRole('row', { name: /Security/ })).toHaveTextContent('Done in 58 s')
    expect(screen.queryByRole('region', { name: 'From proposed to posted' })).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Discarded before posting' })).not.toBeInTheDocument()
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

function actionFetch({ reviews, action }) {
  const shown = [...reviews]

  return vi.fn(async (url, options) => {
    if (url.includes(ACTIVITY_PATH)) return respond(ACTIVITY)
    if (options?.method === 'POST') return action()

    const review = shown.length > 1 ? shown.shift() : shown[0]

    return respond({ now: SERVER_NOW, review })
  })
}

function postCalls() {
  return global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')
}

describe('ReviewPage cancel', () => {
  it('cancels a running review in the name of the admin and says nothing was posted', async () => {
    global.fetch = actionFetch({ reviews: [REVIEW, CANCELLED], action: () => respond({ cancelled: true }) })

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

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel review' }))

    const status = await screen.findByText('Review cancelled. Nothing was posted on GitHub.')

    expect(status).toHaveAttribute('role', 'status')
    await vi.waitFor(() => expect(status).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Cancel review' })).not.toBeInTheDocument()
    expect(screen.getByText('Cancelled by')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0]).toContain(CANCEL_PATH)
    expect(postCalls()[0][1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('offers cancel on a queued review, not while it posts nor once it ended', async () => {
    global.fetch = actionFetch({ reviews: [{ ...REVIEW, status: 'queued', startedAt: null }], action: vi.fn() })

    const { unmount } = render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('button', { name: 'Cancel review' })).toBeEnabled()

    unmount()
    global.fetch = actionFetch({ reviews: [{ ...REVIEW, step: 'posting' }], action: vi.fn() })

    const posting = render(
      <MemoryRouter initialEntries={[reviewPath('40')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_REVIEW}
            element={<ReviewPage token={TOKEN} onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('button', { name: 'Cancel review' })).toBeDisabled()

    posting.unmount()
    global.fetch = actionFetch({ reviews: [CANCELLED], action: vi.fn() })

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

    expect(await screen.findByRole('heading', { level: 1, name: REVIEW.title })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel review' })).not.toBeInTheDocument()
  })

  it('shows the sentence of the server when the review began posting first, without an alarm', async () => {
    const refusal = 'This review is already being posted on GitHub, so it can no longer be cancelled.'
    const posting = { ...REVIEW, step: 'posting' }

    global.fetch = actionFetch({ reviews: [REVIEW, posting], action: () => respond({ error: refusal }, 409) })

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

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel review' }))

    const status = await screen.findByRole('status')

    await vi.waitFor(() => expect(status).toHaveTextContent(refusal))
    expect(status).not.toHaveClass('review-page__outcome--error')
    expect(screen.getByRole('button', { name: 'Cancel review' })).toBeDisabled()
  })

  it('marks a failure to cancel as an error', async () => {
    global.fetch = actionFetch({
      reviews: [REVIEW],
      action: () => respond({ error: 'Failed to cancel the review.' }, 500),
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

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel review' }))

    expect(await screen.findByText('Failed to cancel the review.', { exact: false })).toHaveClass(
      'review-page__outcome--error'
    )
  })

  it('logs out when the session expired while cancelling', async () => {
    global.fetch = actionFetch({ reviews: [REVIEW], action: () => respond({ error: 'Unauthorized.' }, 401) })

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

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel review' }))

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(postCalls()).toHaveLength(1)
  })
})

describe('ReviewPage gaps', () => {
  const GAPPED = {
    ...DONE,
    state: 'open',
    passes: [{ ...DONE.passes[0], wrappedUp: true }],
    gaps: { codeSource: 'default_branch', notReviewed: [] },
  }
  const WAITING = { ...ACTIVITY, waiting: [{ reviewId: 41, repoFullName: 'acme/shop', prNumber: 1284 }] }

  function gapsFetch(review) {
    let hasAsked = false

    return vi.fn(async (url, options) => {
      if (options?.method === 'POST') {
        hasAsked = true
        return respond({ queued: true })
      }
      if (url.includes(ACTIVITY_PATH)) return respond(hasAsked ? WAITING : ACTIVITY)

      return respond({ now: SERVER_NOW, review })
    })
  }

  it('says what a finished review left out, and asks for a new review that then waits its turn', async () => {
    global.fetch = gapsFetch(GAPPED)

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

    const notice = await screen.findByRole('region', { name: 'Two things were left out' })

    expect(
      within(notice)
        .getAllByRole('listitem')
        .map(item => item.textContent)
    ).toEqual([
      'Security ran out of turns. The pull request was not fully reviewed.',
      'The pull request could not be downloaded. Soporti worked with the diff and the default branch.',
    ])

    await userEvent.click(within(notice).getByRole('button', { name: 'Review again' }))

    expect(await screen.findByText('acme/shop#1284 will be reviewed again.')).toHaveAttribute('role', 'status')
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0]).toContain('/api/admin/reviews/acme/shop/1284/reviews')
    expect(postCalls()[0][1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
    await vi.waitFor(() => expect(within(notice).queryByRole('button')).not.toBeInTheDocument())
  })

  it('does not offer a new review of a merged pull request', async () => {
    global.fetch = gapsFetch({ ...GAPPED, state: 'merged' })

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

    const notice = await screen.findByRole('region', { name: 'Two things were left out' })

    expect(within(notice).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Review again' })).not.toBeInTheDocument()
  })

  it('shows no notice for a finished review that left nothing out', async () => {
    global.fetch = gapsFetch({ ...GAPPED, passes: DONE.passes, gaps: { codeSource: 'pull_request', notReviewed: [] } })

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

    await screen.findByRole('region', { name: 'From proposed to posted' })

    expect(screen.queryByRole('region', { name: /left out$/ })).not.toBeInTheDocument()
  })
})
