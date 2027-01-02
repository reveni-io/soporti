import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import PullRequestPage from './PullRequestPage.jsx'

const POLL_INTERVAL_MS = 5000
const PAGE_PATH = '/api/admin/reviews/acme/shop/1284'
const TITLE = 'Cart drawer: keep the scroll when an item is removed'

function finding(id, fields) {
  return {
    id,
    severity: 'minor',
    category: 'bug',
    path: 'src/cart/CartDrawer.jsx',
    line: 80 + id,
    title: `Finding number ${id}`,
    state: 'unanswered',
    postedAt: '2027-01-01T10:13:00Z',
    fixedCheckedSha: null,
    checks: [],
    replies: [],
    ...fields,
  }
}

function pageBody(fields = {}) {
  return {
    now: '2027-01-02T12:00:00.000Z',
    pullRequest: {
      id: 5,
      repoFullName: 'acme/shop',
      prNumber: 1284,
      title: TITLE,
      state: 'open',
      changedFiles: 14,
      additions: 312,
      deletions: 96,
    },
    findings: [
      finding(1),
      finding(2, {
        state: 'fixed',
        replies: [
          {
            id: 9,
            author: 'marcus-w',
            body: 'Done in the last commit.',
            createdAt: '2027-01-01T11:02:00Z',
            decision: 'fixed',
          },
        ],
      }),
    ],
    textOnlyFindings: [],
    reviews: [{ id: 40, status: 'done' }],
    ...fields,
  }
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function pagePath(prNumber = '1284') {
  return generatePath(ROUTES.ADMIN_PULL_REQUEST, { owner: 'acme', repo: 'shop', prNumber })
}

function advance(ms) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
})

function stubNarrowScreen() {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('PullRequestPage', () => {
  it('loads the pull request with the token, names it and shows its findings', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond(pageBody()))

    const onLabel = vi.fn()

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={onLabel} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.getByText('14 files, +312 −96')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '1 of 2 findings answered' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Finding number 1' })).toBeInTheDocument()

    await waitFor(() => expect(onLabel).toHaveBeenLastCalledWith('acme/shop#1284'))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toContain(PAGE_PATH)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('shows no findings card for a pull request without a finding to answer', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond(pageBody({ findings: [] })))

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: /findings? answered/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Reviews' })).toBeInTheDocument()
  })

  it('puts beside the findings those only in the review text, the reviews and what the pull request changes', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      respond(
        pageBody({
          pullRequest: { ...pageBody().pullRequest, summary: 'Keeps the scroll of the cart drawer.', risk: 'low' },
          textOnlyFindings: [
            {
              id: 8,
              severity: 'minor',
              category: 'bug',
              path: 'src/pages/CartPage.jsx',
              line: 140,
              placement: 'outside_diff',
              title: 'CartPage keeps its own copy of the scroll logic',
            },
          ],
          reviews: [
            { id: 41, status: 'done', found: 1, checkedFixes: 0, commit: '8c1f2ab94e0d' },
            { id: 40, status: 'done', found: 2, checkedFixes: 0, commit: '41d09ce2b7a1' },
          ],
        })
      )
    )

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByRole('heading', { level: 2, name: '1 more, only in the review text' })
    ).toBeInTheDocument()
    expect(screen.getByText('CartPage keeps its own copy of the scroll logic')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Reviews' })).toBeInTheDocument()
    expect(screen.getByText('Second review')).toBeInTheDocument()
    expect(screen.getByText('First review')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'What it changes' })).toBeInTheDocument()
    expect(screen.getByText('Keeps the scroll of the cart drawer.')).toBeInTheDocument()
  })

  it('has the same notice for a number that is not one and for a pull request Soporti never reviewed', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Invalid pull request number.' }, 400))
      .mockResolvedValueOnce(respond({ error: 'Pull request not found.' }, 404))

    const onLabel = vi.fn()

    render(
      <MemoryRouter initialEntries={[pagePath('12a')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={onLabel} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'There is no such pull request' })).toBeInTheDocument()

    render(
      <MemoryRouter initialEntries={[pagePath('9999')]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={onLabel} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { level: 1, name: 'There is no such pull request' })).toHaveLength(2)
    })
    await waitFor(() => expect(onLabel).toHaveBeenLastCalledWith('Pull request not found'))

    expect(screen.getAllByRole('link', { name: 'Back to PR reviews' })).toHaveLength(2)
  })

  it('updates itself while a review runs, keeping the tab picked and the finding open, and stops once the review ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const running = pageBody({
      reviews: [
        { id: 41, status: 'running' },
        { id: 40, status: 'done' },
      ],
    })
    const finished = pageBody({
      findings: [...pageBody().findings, finding(3, { state: 'fixed', fixedCheckedSha: '8c1f2ab94e0d' })],
      reviews: [
        { id: 41, status: 'done' },
        { id: 40, status: 'done' },
      ],
    })
    const bodies = [running, finished]

    global.fetch = vi.fn(async () => respond(bodies.shift() ?? finished))

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Fixed 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Finding number 2' }))
    await advance(POLL_INTERVAL_MS)

    expect(screen.getByRole('button', { name: 'Fixed 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Finding number 2' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Done in the last commit.', { selector: 'p' })).toBeInTheDocument()

    const fixed = screen.getAllByRole('heading', { level: 3 })

    expect(fixed).toHaveLength(2)
    expect(fixed[0]).toHaveAccessibleName('Finding number 2')
    expect(fixed[1]).toHaveAccessibleName('Finding number 3')

    await advance(POLL_INTERVAL_MS * 2)

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toContain(PAGE_PATH)
  })

  it('on a phone, opens a finding on its own screen and goes back to the pull request, on the same finding', async () => {
    stubNarrowScreen()

    global.fetch = vi.fn().mockResolvedValue(respond(pageBody()))

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Finding number 2' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Finding number 2' })).toHaveFocus()
    expect(screen.getByText('Finding 2 of 2')).toBeInTheDocument()
    expect(screen.getByText('Done in the last commit.', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: TITLE })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back to acme/shop#1284' }))

    expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Finding number 2' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finding number 2' })).toHaveFocus()
  })

  it('opens the finding its address names, and its back button stays on the pull request', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond(pageBody()))

    render(
      <MemoryRouter initialEntries={[`${pagePath()}?finding=1`]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Finding number 1' })).toBeInTheDocument()
    expect(screen.getByText('Finding 1 of 2')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back to acme/shop#1284' }))

    expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finding number 1' })).toHaveFocus()
  })

  it('shows a pull request whose last review failed, and does not poll it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    global.fetch = vi.fn().mockResolvedValue(
      respond(
        pageBody({
          reviews: [
            { id: 41, status: 'failed', reason: 'The model did not answer.' },
            { id: 40, status: 'done' },
          ],
        })
      )
    )

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '1 of 2 findings answered' })).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS * 2)

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toContain(PAGE_PATH)
  })

  it('logs out when the session expired', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    const onLogout = vi.fn()

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={onLogout} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the error when the first load fails', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Failed to load the pull request.' }, 500))

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load the pull request.')).toHaveClass('alert--error')
  })
})

const ACTIVITY_PATH = '/api/admin/reviews/activity'
const REQUEST_PATH = '/api/admin/reviews/acme/shop/1284/reviews'
const QUEUED_BODY = pageBody({
  reviews: [
    { id: 41, status: 'queued' },
    { id: 40, status: 'done' },
  ],
})

function activityWith(position) {
  return {
    now: '2027-01-02T12:00:00.000Z',
    running: [],
    waiting: [{ jobId: 9, kind: 'soporti', repoFullName: 'acme/shop', prNumber: 1284, position }],
  }
}

function requestFetch({ bodies, position = 3, action }) {
  const shown = [...bodies]

  return vi.fn(async (url, options) => {
    if (url.includes(ACTIVITY_PATH)) return respond(activityWith(position))
    if (options?.method === 'POST') return action()

    return respond(shown.length > 1 ? shown.shift() : shown[0])
  })
}

function postCalls() {
  return global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')
}

describe('PullRequestPage review again', () => {
  it('asks for a new review and shows its place in the queue', async () => {
    global.fetch = requestFetch({ bodies: [pageBody(), QUEUED_BODY], action: () => respond({ queued: true }, 202) })

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Review again' }))

    const status = await screen.findByText('acme/shop#1284 will be reviewed again.')

    expect(status).toHaveAttribute('role', 'status')
    await vi.waitFor(() => expect(status).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Queued, third in line' })).toBeDisabled()
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0]).toContain(REQUEST_PATH)
    expect(postCalls()[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('shows the place of a review already waiting when the page opens, and nothing on a merged pull request', async () => {
    global.fetch = requestFetch({ bodies: [QUEUED_BODY], position: 2, action: vi.fn() })

    const { unmount } = render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('button', { name: 'Queued, second in line' })).toBeDisabled()

    unmount()
    const merged = pageBody()

    merged.pullRequest.state = 'merged'
    global.fetch = requestFetch({ bodies: [merged], action: vi.fn() })

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Review again' })).not.toBeInTheDocument()
  })

  it('shows the sentence of the server when a review is already waiting, without an alarm', async () => {
    const refusal = 'This pull request already has a review waiting or running.'

    global.fetch = requestFetch({ bodies: [pageBody(), QUEUED_BODY], action: () => respond({ error: refusal }, 409) })

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={vi.fn()} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Review again' }))

    const status = await screen.findByText(refusal)

    expect(status).not.toHaveClass('action-notice--error')
    expect(screen.getByRole('button', { name: 'Queued, third in line' })).toBeDisabled()
  })

  it('logs out when the session expired while asking', async () => {
    global.fetch = requestFetch({ bodies: [pageBody()], action: () => respond({ error: 'Unauthorized.' }, 401) })

    const onLogout = vi.fn()

    render(
      <MemoryRouter initialEntries={[pagePath()]}>
        <Routes>
          <Route
            path={ROUTES.ADMIN_PULL_REQUEST}
            element={<PullRequestPage token="tok" onLogout={onLogout} onLabel={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Review again' }))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(postCalls()).toHaveLength(1)
  })
})
