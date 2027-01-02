import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import AdminReviews from './AdminReviews.jsx'
import { idleReviewActivityFixture, runningReviewFixture } from './__fixtures__/review-activity.js'
import { noFindingsFixture } from './__fixtures__/review-list.js'

const SERVER_NOW = '2027-01-01T12:00:00.000Z'
const POLL_INTERVAL_MS = 5000
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const OPEN_FIRST_PAGE_PATH = '/api/admin/reviews?tab=open&page=1'
const CLOSED_FIRST_PAGE_PATH = '/api/admin/reviews?tab=closed&page=1'
const SEARCH_DEBOUNCE_MS = 300
const LESS_THAN_DEBOUNCE_MS = 50
const API_PREFIX_RE = /^.*\/api/

const REVIEWED_PR = {
  id: 3,
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Refund the shipping cost on partial returns',
  state: 'open',
  openedAt: '2026-12-31T10:00:00Z',
  mergedAt: null,
  closedAt: null,
  commitsSinceReview: 0,
  hasCommitsSinceReview: false,
  reviewsDone: 0,
  review: { id: 40, status: 'running', reason: null, approved: null, requestedAt: null, finishedAt: null },
  findings: noFindingsFixture,
}

function activityBody(fields = {}) {
  return { now: SERVER_NOW, ...idleReviewActivityFixture, ...fields }
}

function listBody(fields = {}) {
  return {
    now: SERVER_NOW,
    page: 1,
    pageSize: 20,
    pullRequests: [REVIEWED_PR],
    counts: { open: 1, closed: 0, all: 1 },
    total: 1,
    repos: ['acme/shop'],
    ...fields,
  }
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function routeFetch({
  activity = () => respond(activityBody()),
  list = () => respond(listBody()),
  action = () => respond({}),
} = {}) {
  return vi.fn(async (url, options) => {
    if (options?.method === 'POST') return action()
    if (url.includes(ACTIVITY_PATH)) return activity()

    return list()
  })
}

function postCalls() {
  return global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')
}

function activityCalls() {
  return global.fetch.mock.calls.filter(([url]) => url.includes(ACTIVITY_PATH))
}

function listCalls() {
  return global.fetch.mock.calls.filter(([url, options]) => !url.includes(ACTIVITY_PATH) && options?.method !== 'POST')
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

describe('AdminReviews', () => {
  it('loads the reviewed pull requests and what runs with the token', async () => {
    global.fetch = routeFetch({
      activity: () => respond(activityBody({ running: [runningReviewFixture] })),
      list: () => respond(listBody()),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
    expect(screen.getByText('Reviewing')).toBeInTheDocument()
    expect(screen.getByText('6 of 49 passes')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toContain(ACTIVITY_PATH)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(listCalls()[0][0]).toContain(OPEN_FIRST_PAGE_PATH)
  })

  it('tells how long ago from the clock of the server, not the one of the browser', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2027-01-01T14:30:00Z'))

    const reviewed = {
      ...REVIEWED_PR,
      review: { ...REVIEWED_PR.review, status: 'done', finishedAt: '2027-01-01T11:00:00Z' },
    }

    global.fetch = routeFetch({ list: () => respond(listBody({ pullRequests: [reviewed] })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('1 h ago')).toBeInTheDocument()
  })

  it('counts the running time from the clock of the server, not the one of the browser', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2027-01-01T12:30:00Z'))

    global.fetch = routeFetch({ activity: () => respond(activityBody({ running: [runningReviewFixture] })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('6 min')).toBeInTheDocument()
  })

  it('asks for the picked tab from its first page', async () => {
    global.fetch = routeFetch({ list: () => respond(listBody({ total: 45 })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))

    await vi.waitFor(() => expect(listCalls()).toHaveLength(2))

    await userEvent.click(screen.getByRole('button', { name: 'Merged and closed 0' }))

    await vi.waitFor(() => expect(listCalls()).toHaveLength(3))

    expect(listCalls()[1][0]).toContain('tab=open&page=2')
    expect(listCalls()[2][0].replace(API_PREFIX_RE, '/api')).toBe(CLOSED_FIRST_PAGE_PATH)
  })

  it('searches by title or number from the first page of the same tab, once the typing stops', async () => {
    global.fetch = routeFetch({ list: () => respond(listBody({ total: 45 })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))

    await vi.waitFor(() => expect(listCalls()).toHaveLength(2))

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search pull requests' }), '#1284')

    await vi.waitFor(() => expect(listCalls()).toHaveLength(3))

    expect(listCalls()[2][0]).toContain('/api/admin/reviews?tab=open&page=1&q=%231284')
  })

  it('asks again without the search as soon as it is cleared, without waiting for the typing to stop', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    global.fetch = routeFetch()

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const search = await screen.findByRole('searchbox', { name: 'Search pull requests' })

    await user.type(search, 'refund')
    await advance(SEARCH_DEBOUNCE_MS)

    expect(listCalls()).toHaveLength(2)

    await user.clear(search)
    await advance(LESS_THAN_DEBOUNCE_MS)

    expect(listCalls()).toHaveLength(3)
    expect(listCalls()[2][0].replace(API_PREFIX_RE, '/api')).toBe(OPEN_FIRST_PAGE_PATH)
  })

  it('says nothing matches when the repository picked has no pull request in the tab', async () => {
    const repos = ['acme/api', 'acme/shop']
    const empty = listBody({ pullRequests: [], counts: { open: 0, closed: 0, all: 0 }, total: 0, repos })

    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) return respond(activityBody())

      return respond(url.includes('repo=') ? empty : listBody({ repos }))
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Repository' }), 'acme/api')

    expect(
      await screen.findByText('No pull request matches. Try another word or clear the filters.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No reviews yet' })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Repository' })).toHaveValue('acme/api')
  })

  it('asks for the first page of the repository picked', async () => {
    global.fetch = routeFetch({ list: () => respond(listBody({ repos: ['acme/api', 'acme/shop'] })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Repository' }), 'acme/api')

    await vi.waitFor(() => expect(listCalls()).toHaveLength(2))

    expect(listCalls()[1][0]).toContain('/api/admin/reviews?tab=open&page=1&repo=acme%2Fapi')
  })

  it('goes back to the last page when the list got shorter than the page it is on', async () => {
    const lists = [listBody({ total: 45 }), listBody({ total: 12 })]

    global.fetch = routeFetch({ list: () => respond(lists.shift() ?? listBody({ total: 12 })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))

    await vi.waitFor(() => expect(listCalls()).toHaveLength(3))

    expect(listCalls()[1][0]).toContain('tab=open&page=2')
    expect(listCalls()[2][0].replace(API_PREFIX_RE, '/api')).toBe(OPEN_FIRST_PAGE_PATH)
  })

  it('polls while something runs or waits and stops once nothing does', async () => {
    vi.useFakeTimers()

    const queued = { ...REVIEWED_PR, review: { ...REVIEWED_PR.review, status: 'queued' } }
    const reviewed = { ...REVIEWED_PR, review: { ...REVIEWED_PR.review, status: 'done', finishedAt: SERVER_NOW } }
    const activities = [
      activityBody({ running: [runningReviewFixture] }),
      activityBody({ waiting: [{ ...runningReviewFixture, position: 1, startsAt: SERVER_NOW }] }),
      activityBody(),
    ]
    const rows = [REVIEWED_PR, queued, reviewed]

    global.fetch = routeFetch({
      activity: () => respond(activities.length > 1 ? activities.shift() : activities[0]),
      list: () => respond(listBody({ pullRequests: [rows.length > 1 ? rows.shift() : rows[0]] })),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await advance(0)

    expect(screen.getByText('6 of 49 passes')).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.getByText('Next in line')).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.getByText('Reviewed')).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS * 4)

    expect(global.fetch).toHaveBeenCalledTimes(6)
    expect(global.fetch.mock.calls.map(([url]) => url.replace(API_PREFIX_RE, '/api'))).toEqual([
      ACTIVITY_PATH,
      OPEN_FIRST_PAGE_PATH,
      ACTIVITY_PATH,
      OPEN_FIRST_PAGE_PATH,
      ACTIVITY_PATH,
      OPEN_FIRST_PAGE_PATH,
    ])
    expect(global.fetch.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer tok')).toBe(true)
  })

  it('keeps the rows it shows and tries again when the picked tab fails to load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const closed = { ...REVIEWED_PR, id: 9, title: 'Translate the return portal', state: 'merged' }
    const results = [
      respond(listBody()),
      respond({ error: 'Database is down.' }, 500),
      respond(listBody({ pullRequests: [closed] })),
    ]

    global.fetch = routeFetch({ list: () => results.shift() })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('button', { name: /Merged and closed/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down.')
    expect(screen.getByText('Refund the shipping cost on partial returns')).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Translate the return portal')).toBeInTheDocument()
    expect(listCalls().map(([url]) => url.replace(API_PREFIX_RE, '/api'))).toEqual([
      OPEN_FIRST_PAGE_PATH,
      CLOSED_FIRST_PAGE_PATH,
      CLOSED_FIRST_PAGE_PATH,
    ])
  })

  it('tells that reviews are off while the GitHub webhook has no secret', async () => {
    global.fetch = routeFetch({ activity: () => respond(activityBody({ webhookConfigured: false })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Reviews are off' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set up GitHub' })).toHaveAttribute('href', ROUTES.ADMIN_GITHUB)
    expect(screen.getByRole('link', { name: 'Refund the shipping cost on partial returns' })).toBeInTheDocument()
    expect(screen.queryByText('Nothing to review.')).not.toBeInTheDocument()
  })

  it('still shows what runs when the webhook secret was removed in the meantime', async () => {
    global.fetch = routeFetch({
      activity: () => respond(activityBody({ webhookConfigured: false, running: [runningReviewFixture] })),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Reviews are off' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reviewing now' })).toBeInTheDocument()
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()

    global.fetch = routeFetch({ activity: () => respond({ error: 'Unauthorized' }, 401) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))

    expect(onLogout).toHaveBeenCalledWith()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the error when the first load fails and the list once a later try loads', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const lists = [respond({ error: 'Failed to load the pull requests.' }, 500)]

    global.fetch = routeFetch({ list: () => lists.shift() ?? respond(listBody({ pullRequests: [REVIEWED_PR] })) })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Failed to load the pull requests.')).toBeInTheDocument()

    await advance(POLL_INTERVAL_MS)

    expect(screen.queryByText('Failed to load the pull requests.')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Refund the shipping cost on partial returns' })).toBeInTheDocument()
  })
})

describe('AdminReviews actions', () => {
  const FAILED_PR = {
    ...REVIEWED_PR,
    review: {
      id: 39,
      status: 'failed',
      reason: 'model_unavailable',
      approved: null,
      requestedAt: '2027-01-01T11:00:00Z',
      finishedAt: '2027-01-01T11:10:00Z',
    },
  }
  const WAITING_REVIEWS = [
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
      kind: 'review_requested',
      repoFullName: 'acme/web',
      prNumber: 88,
      title: 'Bump the checkout SDK',
      requestedBy: 'lee-chen',
      restarts: 0,
      position: 2,
      requestedAt: '2027-01-01T11:59:00Z',
      startsAt: '2027-01-01T11:59:00Z',
    },
  ]

  it('cancels a running review, says nothing was posted, reloads and keeps the focus on that sentence', async () => {
    global.fetch = routeFetch({
      activity: () => respond(activityBody({ running: [runningReviewFixture] })),
      action: () => respond({ cancelled: true }),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel the review of acme/shop#1284' }))

    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('acme/shop#1284 was cancelled. Nothing was posted.')
    )
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveFocus())
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/40/cancel')
    expect(postCalls()[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(activityCalls()).toHaveLength(2)
  })

  it('shows the sentence of the server when the review can no longer be cancelled, and reloads', async () => {
    const posting = 'This review is already being posted on GitHub, so it can no longer be cancelled.'

    global.fetch = routeFetch({
      activity: () => respond(activityBody({ running: [runningReviewFixture] })),
      action: () => respond({ error: posting }, 409),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel the review of acme/shop#1284' }))

    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(posting))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(activityCalls()).toHaveLength(2)
  })

  it('moves a waiting review to the front of the queue', async () => {
    global.fetch = routeFetch({
      activity: () => respond(activityBody({ waiting: WAITING_REVIEWS })),
      action: () => respond({ moved: true }),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Review acme/web#88 next' }))

    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('acme/web#88 will be reviewed next.'))
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/42/move-up')
  })

  it('asks for a failed review again from its row', async () => {
    global.fetch = routeFetch({
      list: () => respond(listBody({ pullRequests: [FAILED_PR] })),
      action: () => respond({ queued: true }, 202),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Try acme/shop#1284 again' }))

    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('acme/shop#1284 will be reviewed again.')
    )
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/acme/shop/1284/reviews')
    expect(listCalls()).toHaveLength(2)
  })

  it('dismisses the notice that was shown, says so with the focus on that sentence and reports the new count', async () => {
    const noticed = {
      ...REVIEWED_PR,
      review: { ...REVIEWED_PR.review, status: 'done', finishedAt: '2026-12-31T10:30:00Z' },
      attention: {
        noticeAt: '2027-01-01T10:30:00Z',
        findings: 1,
        bySeverity: { critical: 0, major: 1, minor: 0, nit: 0 },
        waitingSince: '2026-12-31T10:30:00Z',
        findingId: 91,
        hasFailed: false,
      },
    }
    const onAttentionCount = vi.fn()
    let isDismissed = false

    global.fetch = routeFetch({
      list: () => {
        const attention = isDismissed ? 0 : 1

        return respond(
          listBody({ pullRequests: isDismissed ? [] : [noticed], counts: { open: 1, attention, closed: 0, all: 1 } })
        )
      },
      action: () => {
        isDismissed = true

        return respond({ dismissed: true })
      },
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} onAttentionCount={onAttentionCount} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss the notice of acme/shop#1284' }))

    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('The notice of acme/shop#1284 was dismissed.')
    )
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveFocus())
    expect(postCalls()).toHaveLength(1)
    expect(postCalls()[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/acme/shop/1284/dismiss')
    expect(JSON.parse(postCalls()[0][1].body)).toEqual({ noticeAt: '2027-01-01T10:30:00Z' })
    expect(onAttentionCount.mock.calls).toEqual([[1], [0]])
  })

  it('blocks the button while its request is in flight, so a second click sends nothing', async () => {
    let answer
    const answered = new Promise(resolve => {
      answer = resolve
    })

    global.fetch = routeFetch({
      list: () => respond(listBody({ pullRequests: [FAILED_PR] })),
      action: () => answered.then(() => respond({ queued: true }, 202)),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const tryAgain = await screen.findByRole('button', { name: 'Try acme/shop#1284 again' })

    await userEvent.click(tryAgain)
    await userEvent.click(tryAgain)

    expect(tryAgain).toBeDisabled()

    answer()

    await vi.waitFor(() => expect(screen.getByRole('status')).not.toBeEmptyDOMElement())
    expect(postCalls()).toHaveLength(1)
  })

  it('says the request failed and lets the admin try once more', async () => {
    global.fetch = routeFetch({
      activity: () => respond(activityBody({ running: [runningReviewFixture] })),
      action: () => respond({ error: 'Failed to cancel the review.' }, 500),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const cancel = await screen.findByRole('button', { name: 'Cancel the review of acme/shop#1284' })

    await userEvent.click(cancel)

    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Failed to cancel the review.'))
    expect(cancel).toBeEnabled()
  })

  it('logs out when the session expired while cancelling, without reloading', async () => {
    const onLogout = vi.fn()

    global.fetch = routeFetch({
      activity: () => respond(activityBody({ running: [runningReviewFixture] })),
      action: () => respond({ error: 'Unauthorized' }, 401),
    })

    render(
      <MemoryRouter>
        <AdminReviews token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel the review of acme/shop#1284' }))

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(activityCalls()).toHaveLength(1)
  })
})
