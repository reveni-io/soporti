import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { idleReviewActivityFixture } from '../../__fixtures__/review-activity.js'
import { useReviewPage } from './useReviewPage.js'

const SERVER_NOW = '2027-01-01T12:00:00.000Z'
const POLL_INTERVAL_MS = 5000
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const REVIEW_ID = '40'
const REVIEW_PATH = `/api/admin/reviews/${REVIEW_ID}`
const MISSING_REVIEW_PATH = '/api/admin/reviews/999'
const INVALID_REVIEW_PATH = '/api/admin/reviews/abc'
const LOAD_ERROR = 'Failed to load the review.'
const ACTIVITY = { now: SERVER_NOW, ...idleReviewActivityFixture }
const REVIEW = { id: Number(REVIEW_ID), status: 'running', repoFullName: 'acme/shop', prNumber: 1284 }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function routeFetch(review) {
  return vi.fn(async url => {
    if (url.includes(ACTIVITY_PATH)) return respond(ACTIVITY)

    return review()
  })
}

function reviewUrls() {
  return global.fetch.mock.calls.map(([url]) => url).filter(url => !url.includes(ACTIVITY_PATH))
}

function advance(ms) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useReviewPage', () => {
  it('loads the review with what runs and keeps polling while it runs', async () => {
    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: REVIEW }))

    const { result } = renderHook(() => useReviewPage({ token: 'tok', reviewId: REVIEW_ID, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data.review).toEqual(REVIEW)
    expect(result.current.data.activity).toEqual(ACTIVITY)
    expect(result.current.isLive).toBe(true)
    expect(reviewUrls()).toHaveLength(1)
    expect(reviewUrls()[0]).toContain(REVIEW_PATH)

    await advance(POLL_INTERVAL_MS)

    expect(reviewUrls()).toHaveLength(2)
    expect(reviewUrls()[1]).toContain(REVIEW_PATH)
  })

  it('stops polling once the review has ended', async () => {
    global.fetch = routeFetch(() => respond({ now: SERVER_NOW, review: { ...REVIEW, status: 'cancelled' } }))

    const { result } = renderHook(() => useReviewPage({ token: 'tok', reviewId: REVIEW_ID, onLogout: vi.fn() }))

    await advance(0)
    await advance(POLL_INTERVAL_MS * 2)

    expect(result.current.isLive).toBe(false)
    expect(reviewUrls()).toHaveLength(1)
    expect(reviewUrls()[0]).toContain(REVIEW_PATH)
  })

  it('gives no review for an id that does not exist or is not valid, without an error', async () => {
    const statuses = [404, 400]

    global.fetch = routeFetch(() => respond({ error: 'Review not found.' }, statuses.shift()))

    const missing = renderHook(() => useReviewPage({ token: 'tok', reviewId: '999', onLogout: vi.fn() }))
    const invalid = renderHook(() => useReviewPage({ token: 'tok', reviewId: 'abc', onLogout: vi.fn() }))

    await advance(0)

    expect(missing.result.current.data.review).toBeNull()
    expect(invalid.result.current.data.review).toBeNull()
    expect(missing.result.current.error).toBeFalsy()
    expect(missing.result.current.isLive).toBe(false)
    expect(reviewUrls()).toHaveLength(2)
    expect(reviewUrls().sort()).toEqual([
      expect.stringContaining(MISSING_REVIEW_PATH),
      expect.stringContaining(INVALID_REVIEW_PATH),
    ])
  })

  it('reports any other failure as an error and tries again until the review loads', async () => {
    const reviews = [respond({ error: LOAD_ERROR }, 500)]

    global.fetch = routeFetch(() => reviews.shift() ?? respond({ now: SERVER_NOW, review: REVIEW }))

    const { result } = renderHook(() => useReviewPage({ token: 'tok', reviewId: REVIEW_ID, onLogout: vi.fn() }))

    await advance(0)

    expect(result.current.data).toBeNull()
    expect(result.current.error).toBe(LOAD_ERROR)

    await advance(POLL_INTERVAL_MS)

    expect(result.current.error).toBeNull()
    expect(result.current.data.review).toEqual(REVIEW)
    expect(reviewUrls()).toHaveLength(2)
    expect(reviewUrls()[1]).toContain(REVIEW_PATH)
  })
})
