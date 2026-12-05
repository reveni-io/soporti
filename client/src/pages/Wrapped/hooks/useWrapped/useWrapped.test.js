import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useWrapped } from './useWrapped.js'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useWrapped', () => {
  it('loads the wrapped once with the token', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ wrapped: { year: 2031 } }))

    const { result } = renderHook(() => useWrapped('tok', vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.wrapped).toEqual({ year: 2031 })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/wrapped')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('logs out on a 401 instead of showing an error', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Expired.' }, 401))
    const onLogout = vi.fn()

    const { result } = renderHook(() => useWrapped('tok', onLogout))
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))

    expect(result.current.error).toBeNull()
    expect(result.current.wrapped).toBeNull()
  })

  it('reports the error message of a failed request', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Could not load your Wrapped.' }, 500))

    const { result } = renderHook(() => useWrapped('tok', vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Could not load your Wrapped.')
  })
})
