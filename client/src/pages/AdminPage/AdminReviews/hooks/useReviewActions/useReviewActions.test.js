import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useReviewActions } from './useReviewActions.js'

const API_PREFIX_RE = /^.*\/api/
const RUN = { reviewId: 40, repoFullName: 'acme/shop', prNumber: 1284 }
const WAITING = { reviewId: 42, repoFullName: 'acme/web', prNumber: 88 }
const PULL_REQUEST = { id: 3, repoFullName: 'acme/shop', prNumber: 1284 }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function pathOf(call) {
  return call[0].replace(API_PREFIX_RE, '/api')
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useReviewActions', () => {
  it('cancels a review in the name of the signed-in admin and tells so once the screen reloaded', async () => {
    const reload = vi.fn(async () => {})

    global.fetch = vi.fn().mockResolvedValue(respond({ cancelled: true }))

    const { result } = renderHook(() => useReviewActions({ token: 'tok', onLogout: vi.fn(), reload }))

    await act(() => result.current.cancel(RUN))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(pathOf(global.fetch.mock.calls[0])).toBe('/api/admin/reviews/40/cancel')
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledWith()
    expect(result.current.notice).toEqual({
      text: 'acme/shop#1284 was cancelled. Nothing was posted.',
      isError: false,
      isDone: true,
    })
    expect(result.current.isSending).toBe(false)
  })

  it('moves a waiting review up and asks for a failed one again', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}))

    const { result } = renderHook(() =>
      useReviewActions({ token: 'tok', onLogout: vi.fn(), reload: vi.fn(async () => {}) })
    )

    await act(() => result.current.moveUp(WAITING))

    expect(result.current.notice.text).toBe('acme/web#88 will be reviewed next.')

    await act(() => result.current.retry(PULL_REQUEST))

    expect(global.fetch.mock.calls.map(pathOf)).toEqual([
      '/api/admin/reviews/42/move-up',
      '/api/admin/reviews/acme/shop/1284/reviews',
    ])
    expect(result.current.notice.text).toBe('acme/shop#1284 will be reviewed again.')
  })

  it('shows the sentence of the server for a refusal as news, and a failure as an error', async () => {
    const refusal = 'This pull request already has a review waiting or running.'
    const reload = vi.fn(async () => {})

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: refusal }, 409))
      .mockResolvedValueOnce(respond({ error: 'Failed to ask for a review.' }, 500))

    const { result } = renderHook(() => useReviewActions({ token: 'tok', onLogout: vi.fn(), reload }))

    await act(() => result.current.retry(PULL_REQUEST))

    expect(result.current.notice).toEqual({ text: refusal, isError: false, isDone: false })

    await act(() => result.current.retry(PULL_REQUEST))

    expect(result.current.notice).toEqual({ text: 'Failed to ask for a review.', isError: true, isDone: false })
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('sends nothing more while an action is in flight', async () => {
    let answer
    const answered = new Promise(resolve => {
      answer = resolve
    })

    global.fetch = vi.fn(() => answered.then(() => respond({ cancelled: true })))

    const { result } = renderHook(() =>
      useReviewActions({ token: 'tok', onLogout: vi.fn(), reload: vi.fn(async () => {}) })
    )

    let first

    act(() => {
      first = result.current.cancel(RUN)
    })

    expect(result.current.isSending).toBe(true)

    await act(() => result.current.moveUp(WAITING))

    answer()
    await act(() => first)

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(pathOf(global.fetch.mock.calls[0])).toBe('/api/admin/reviews/40/cancel')
  })

  it('logs out without reloading when the session expired', async () => {
    const onLogout = vi.fn()
    const reload = vi.fn(async () => {})

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    const { result } = renderHook(() => useReviewActions({ token: 'tok', onLogout, reload }))

    await act(() => result.current.cancel(RUN))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(reload).not.toHaveBeenCalled()
    expect(result.current.notice).toBeNull()
  })
})
