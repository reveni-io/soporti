import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePullRequestPage } from './usePullRequestPage.js'

const POLL_INTERVAL_MS = 5000
const PAGE_PATH = '/api/admin/reviews/acme/shop/1284'
const ADDRESS = { owner: 'acme', repo: 'shop', prNumber: '1284' }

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
  return global.fetch.mock.calls.map(([url]) => url)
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

    global.fetch = vi.fn(async () => respond(pages.shift() ?? page('done')))

    const { result } = renderHook(() => usePullRequestPage({ token: 'tok', ...ADDRESS, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.isLive).toBe(true)

    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS * 2)

    expect(result.current.isLive).toBe(false)
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(pageUrls().every(url => url.includes(PAGE_PATH))).toBe(true)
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

    expect(invalid.result.current.data).toEqual({ page: null, clockOffsetMs: 0 })
    expect(missing.result.current.data).toEqual({ page: null, clockOffsetMs: 0 })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(pageUrls()[0]).toContain('/api/admin/reviews/acme/shop/12a')
  })
})
