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

function routeFetch({ activity = () => respond(activityBody()), list = () => respond(listBody()) } = {}) {
  return vi.fn(async url => {
    if (url.includes(ACTIVITY_PATH)) return activity()

    return list()
  })
}

function listCalls() {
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
