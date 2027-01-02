import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useAttentionCount } from './useAttentionCount.js'

const API_PREFIX_RE = /^.*\/api/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useAttentionCount', () => {
  it('counts the pull requests that need attention with the token and again on every section', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ count: 3 }))
      .mockResolvedValueOnce(respond({ count: 2 }))

    const { result, rerender } = renderHook(props => useAttentionCount(props), {
      initialProps: { token: 'tok', reloadKey: 'stats' },
    })

    expect(result.current.count).toBeNull()
    await waitFor(() => expect(result.current.count).toBe(3))

    rerender({ token: 'tok', reloadKey: 'users' })

    await waitFor(() => expect(result.current.count).toBe(2))
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/attention')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('keeps the count the list reported over an answer that was already on its way', async () => {
    let answer

    global.fetch = vi.fn(
      () =>
        new Promise(resolve => {
          answer = resolve
        })
    )

    const { result } = renderHook(() => useAttentionCount({ token: 'tok', reloadKey: 'reviews' }))

    act(() => result.current.report(1))
    await act(async () => answer(respond({ count: 4 })))

    expect(result.current.count).toBe(1)
  })

  it('shows no count when it cannot be read, once the failed answer was read', async () => {
    const failed = respond({ error: 'Failed to count.' }, 500)
    const onLogout = vi.fn()

    vi.spyOn(failed, 'json')
    global.fetch = vi.fn().mockResolvedValue(failed)

    const { result } = renderHook(() => useAttentionCount({ token: 'tok', onLogout, reloadKey: 'stats' }))

    await waitFor(() => expect(failed.json).toHaveBeenCalledTimes(1))
    await act(async () => {})

    expect(result.current.count).toBeNull()
    expect(onLogout).not.toHaveBeenCalled()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/attention')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('drops the number of the previous section when the count of the next one fails', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ count: 4 }))
      .mockResolvedValueOnce(respond({ error: 'Failed to count.' }, 500))

    const { result, rerender } = renderHook(props => useAttentionCount(props), {
      initialProps: { token: 'tok', reloadKey: 'stats' },
    })

    await waitFor(() => expect(result.current.count).toBe(4))

    rerender({ token: 'tok', reloadKey: 'users' })

    await waitFor(() => expect(result.current.count).toBeNull())
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0].replace(API_PREFIX_RE, '/api')).toBe('/api/admin/reviews/attention')
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    const { result } = renderHook(() => useAttentionCount({ token: 'tok', onLogout, reloadKey: 'stats' }))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.count).toBeNull()
  })
})
