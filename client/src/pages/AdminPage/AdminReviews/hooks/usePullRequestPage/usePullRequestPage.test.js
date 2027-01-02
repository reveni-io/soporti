import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePullRequestPage } from './usePullRequestPage.js'

const POLL_INTERVAL_MS = 5000
const PAGE_PATH = '/api/admin/reviews/acme/shop/1284'
const ADDRESS = { owner: 'acme', repo: 'shop', prNumber: '1284' }
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const ACTIVITY = {
  now: '2027-01-02T09:01:00.000Z',
  running: [],
  waiting: [
    { jobId: 7, kind: 'synchronize', repoFullName: 'acme/web', prNumber: 90, position: 1 },
    { jobId: 8, kind: 'mention', repoFullName: 'acme/shop', prNumber: 1284, position: 2 },
    { jobId: 9, kind: 'soporti', repoFullName: 'acme/shop', prNumber: 1284, position: 3 },
  ],
}

function page(reviewStatus) {
  return {
    now: '2027-01-02T09:01:00.000Z',
    pullRequest: { repoFullName: 'acme/shop', prNumber: 1284 },
    findings: [],
    textOnlyFindings: [],
    reviews: [{ id: 40, status: reviewStatus }],
  }
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function advance(ms) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function pageUrls() {
  return global.fetch.mock.calls.map(([url]) => url).filter(url => !url.includes(ACTIVITY_PATH))
}

function activityUrls() {
  return global.fetch.mock.calls.map(([url]) => url).filter(url => url.includes(ACTIVITY_PATH))
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-02T09:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('usePullRequestPage', () => {
  it('loads the pull request by its address with the token and measures how far the server clock is', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond(page('done')))

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data.page.pullRequest.prNumber).toBe(1284)
    expect(result.current.data.clockOffsetMs).toBe(60_000)
    expect(result.current.isLive).toBe(false)
    expect(result.current.recoveredTextFindings).toBe(0)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(pageUrls()[0]).toContain(PAGE_PATH)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('counts the findings in the text of the reviews recovered from github', async () => {
    const recovered = {
      ...page('done'),
      reviews: [
        { id: 41, status: 'done', recovered: true, textFindings: 2 },
        { id: 40, status: 'done', recovered: true, textFindings: 3 },
        { id: 39, status: 'done', recovered: false, textFindings: null },
      ],
    }

    global.fetch = vi.fn().mockResolvedValue(respond(recovered))

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    expect(result.current.recoveredTextFindings).toBe(0)

    await advance(0)

    expect(result.current.recoveredTextFindings).toBe(5)
  })

  it('keeps polling while one of its reviews waits or runs, and stops once it ended', async () => {
    const pages = [page('queued'), page('running'), page('done')]

    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) return respond(ACTIVITY)

      return respond(pages.shift() ?? page('done'))
    })

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.isLive).toBe(true)

    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS * 2)

    expect(result.current.isLive).toBe(false)
    expect(pageUrls()).toHaveLength(3)
    expect(pageUrls().every(url => url.includes(PAGE_PATH))).toBe(true)
    expect(activityUrls()).toHaveLength(1)
  })

  it('finds the place in the queue of a review of this pull request that waits, leaving out its questions', async () => {
    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) return respond(ACTIVITY)

      return respond(page('queued'))
    })

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data.queuePlace).toBe(3)
    expect(activityUrls()).toHaveLength(1)
    expect(global.fetch.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer tok')).toBe(true)
  })

  it('still shows the page without a place when the queue cannot be loaded', async () => {
    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) return respond({ error: 'Failed to load the reviews in progress.' }, 500)

      return respond(page('queued'))
    })

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data.page.reviews).toEqual([{ id: 40, status: 'queued' }])
    expect(result.current.data.queuePlace).toBeNull()
    expect(result.current.error).toBeNull()
    expect(activityUrls()).toHaveLength(1)
  })

  it('logs out when the session expired while loading the queue', async () => {
    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) return respond({ error: 'Unauthorized.' }, 401)

      return respond(page('queued'))
    })

    const onLogout = vi.fn()

    renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout }))

    await advance(0)

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('does not load the queue when no review of the pull request waits', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond(page('running')))

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data.queuePlace).toBeNull()
    expect(activityUrls()).toHaveLength(0)
  })

  it('gives no page, and does not poll, for an address that is invalid or that Soporti never reviewed', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Invalid pull request number.' }, 400))
      .mockResolvedValue(respond({ error: 'Pull request not found.' }, 404))

    const invalid = renderHook(() =>
      usePullRequestPage({ token: 'tok', ...ADDRESS, prNumber: '12a', onLogout: vi.fn() })
    )
    const missing = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)
    await advance(POLL_INTERVAL_MS * 2)

    expect(invalid.result.current.data).toEqual({ page: null, queuePlace: null, clockOffsetMs: 0 })
    expect(missing.result.current.data).toEqual({ page: null, queuePlace: null, clockOffsetMs: 0 })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(pageUrls()[0]).toContain('/api/admin/reviews/acme/shop/12a')
  })
})
