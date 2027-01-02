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

  it('shows no count while it cannot be read', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Failed.' }, 500))

    const { result } = renderHook(() => useAttentionCount({ token: 'tok', reloadKey: 'stats' }))

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(result.current.count).toBeNull()
  })
})
