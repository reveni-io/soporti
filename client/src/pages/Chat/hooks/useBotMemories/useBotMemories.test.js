import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBotMemories } from './useBotMemories.js'

const MEMORY = { id: 12, content: 'Warned about CHK-123', createdAt: '2026-12-10T14:00:00.000Z' }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useBotMemories', () => {
  it('loads the memories of the bot', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ memories: [MEMORY] }))

    const { result } = renderHook(() => useBotMemories('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.memories).toEqual([MEMORY])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/memories')
  })

  it('forgets one memory and reloads the list', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ memories: [MEMORY] }))
      .mockResolvedValueOnce(respond({ ok: true }))
      .mockResolvedValue(respond({ memories: [] }))
    const { result } = renderHook(() => useBotMemories('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.forget(12)
    })

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/3/memories/12')
    expect(global.fetch.mock.calls[1][1].method).toBe('DELETE')
    expect(result.current.memories).toEqual([])
  })

  it('forgets everything and reloads the list', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ memories: [MEMORY] }))
      .mockResolvedValueOnce(respond({ ok: true }))
      .mockResolvedValue(respond({ memories: [] }))
    const { result } = renderHook(() => useBotMemories('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.forgetAll()
    })

    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/3/memories')
    expect(global.fetch.mock.calls[1][1].method).toBe('DELETE')
    expect(result.current.memories).toEqual([])
  })

  it('keeps the list and exposes the error when a change fails', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ memories: [MEMORY] }))
      .mockResolvedValue(respond({}, 500))
    const { result } = renderHook(() => useBotMemories('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.forget(12)
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(result.current.actionError).toBe('Failed to forget the memory')
    expect(result.current.memories).toEqual([MEMORY])
  })

  it('logs out when a change answers 401', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ memories: [MEMORY] }))
      .mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()
    const { result } = renderHook(() => useBotMemories('tok', 3, onLogout))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.forgetAll()
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.actionError).toBeNull()
  })
})
