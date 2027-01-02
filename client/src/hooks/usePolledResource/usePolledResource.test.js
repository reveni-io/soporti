import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { listVideos } from '../../services/services.js'
import { usePolledResource } from './usePolledResource.js'

const INTERVAL_MS = 1000

const VIDEOS_URL_RE = /\/api\/videos$/

const AUTHORIZATION = 'Bearer tok'
const GET_OPTIONS = { method: 'GET', headers: { Authorization: AUTHORIZATION } }

const LOAD_ERROR = 'Failed to load your videos'

function isRunning(data) {
  return data.videos.some(video => video.status === 'running')
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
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

describe('usePolledResource', () => {
  it('loads the resource once with the token when nothing is in progress', async () => {
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi.fn().mockResolvedValue(respond(ready))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await advance(INTERVAL_MS * 3)

    expect(result.current.loading).toBe(false)
    expect(result.current.data).toEqual(ready)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(AUTHORIZATION)
  })

  it('polls while the resource is in progress and stops once it settles', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(running))
      .mockResolvedValueOnce(respond(running))
      .mockResolvedValue(respond(ready))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    expect(result.current.data).toEqual(running)

    await advance(INTERVAL_MS)
    await advance(INTERVAL_MS)
    expect(result.current.data).toEqual(ready)

    await advance(INTERVAL_MS * 5)
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls).toEqual([
      [expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS],
      [expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS],
      [expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS],
    ])
  })

  it('stops polling on unmount', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }

    global.fetch = vi.fn().mockResolvedValue(respond(running))

    const { unmount } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await advance(INTERVAL_MS)
    unmount()
    await advance(INTERVAL_MS * 5)

    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('starts polling when new data is set in progress', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi.fn().mockResolvedValueOnce(respond(ready)).mockResolvedValue(respond(ready))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await act(() => result.current.setData(running))
    await advance(INTERVAL_MS)

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenLastCalledWith(expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
    expect(result.current.data).toEqual(ready)
  })

  it('exposes the error and clears it on the next successful poll', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(running))
      .mockResolvedValueOnce(respond({}, 500))
      .mockResolvedValue(respond(ready))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await advance(INTERVAL_MS)
    expect(result.current.error).toBe(LOAD_ERROR)
    expect(result.current.data).toEqual(running)

    await advance(INTERVAL_MS)
    expect(result.current.error).toBeNull()
    expect(result.current.data).toEqual(ready)
  })

  it.each([500, 429])('tries again at its interval when the first load fails with a passing %i', async status => {
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi.fn().mockResolvedValueOnce(respond({}, status)).mockResolvedValue(respond(ready))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)

    expect(result.current.error).toBe(LOAD_ERROR)
    expect(result.current.data).toBeNull()

    await advance(INTERVAL_MS)

    expect(result.current.error).toBeNull()
    expect(result.current.data).toEqual(ready)

    await advance(INTERVAL_MS * 3)

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
  })

  it('does not try again when the server refused the first load, or when it never polls', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(respond({}, 404)).mockResolvedValue(respond({}, 500))

    const refused = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })
    const neverPolls = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: 0, shouldPoll: () => false })
    })

    await advance(0)
    await advance(INTERVAL_MS * 3)

    expect(refused.result.current.error).toBe(LOAD_ERROR)
    expect(neverPolls.result.current.error).toBe(LOAD_ERROR)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls).toEqual([
      [expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS],
      [expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS],
    ])
  })

  it('logs out on a 401 without exposing an error', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning, onLogout })
    })

    await advance(0)

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })

  it('ignores a response that lands after unmount', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    let resolveFetch

    global.fetch = vi.fn().mockReturnValue(new Promise(resolve => (resolveFetch = resolve)))

    const { result, unmount } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })
    unmount()
    resolveFetch(respond(running))
    await advance(INTERVAL_MS * 3)

    expect(result.current.data).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
  })

  it('fetches the resource again on demand', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const ready = { videos: [{ id: 'a', status: 'ready' }] }

    global.fetch = vi.fn().mockResolvedValueOnce(respond(ready)).mockResolvedValue(respond(running))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: () => false })
    })

    await advance(0)
    expect(result.current.data).toEqual(ready)

    await act(async () => {
      await result.current.reload()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenLastCalledWith(expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
    expect(result.current.data).toEqual(running)
  })

  it('keeps a newer answer when an older request lands after it', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const both = {
      videos: [
        { id: 'a', status: 'running' },
        { id: 'b', status: 'running' },
      ],
    }
    let answerPoll = null

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(running))
      .mockImplementationOnce(() => new Promise(resolve => (answerPoll = resolve)))
      .mockResolvedValueOnce(respond(both))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await advance(INTERVAL_MS)
    await act(async () => {
      await result.current.reload()
    })

    expect(result.current.data).toEqual(both)

    await act(async () => {
      answerPoll(respond(running))
    })

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch).toHaveBeenNthCalledWith(3, expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
    expect(result.current.data).toEqual(both)
  })

  it('keeps data replaced here over an answer to a request sent before it', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const replaced = {
      videos: [
        { id: 'a', status: 'running' },
        { id: 'c', status: 'running' },
      ],
    }
    let answerPoll = null

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(running))
      .mockImplementationOnce(() => new Promise(resolve => (answerPoll = resolve)))

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(0)
    await advance(INTERVAL_MS)
    await act(() => result.current.replaceData(replaced))

    await act(async () => {
      answerPoll(respond(running))
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(VIDEOS_URL_RE), GET_OPTIONS)
    expect(result.current.data).toEqual(replaced)
  })

  it('does not reload without a token', async () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: null, intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await act(async () => {
      await result.current.reload()
    })

    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('ignores a reload that lands after unmount', async () => {
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const ready = { videos: [{ id: 'a', status: 'ready' }] }
    let resolveReload

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(ready))
      .mockReturnValue(new Promise(resolve => (resolveReload = resolve)))

    const { result, unmount } = renderHook(() => {
      return usePolledResource(listVideos, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: () => false })
    })

    await advance(0)
    const pending = result.current.reload()
    unmount()
    resolveReload(respond(running))
    await act(async () => {
      await pending
    })

    expect(result.current.data).toEqual(ready)
  })

  it('ignores a reload that lands after the resource it fetched was replaced by another', async () => {
    const ready = { videos: [{ id: 'a', status: 'ready' }] }
    const running = { videos: [{ id: 'a', status: 'running' }] }
    const other = { videos: [{ id: 'b', status: 'ready' }] }
    let resolveReload

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond(ready))
      .mockReturnValueOnce(new Promise(resolve => (resolveReload = resolve)))
      .mockResolvedValue(respond(other))

    const { result, rerender } = renderHook(
      ({ fetchResource }) => {
        return usePolledResource(fetchResource, { token: 'tok', intervalMs: INTERVAL_MS, shouldPoll: () => false })
      },
      { initialProps: { fetchResource: listVideos } }
    )
    await advance(0)
    const pending = result.current.reload()
    rerender({ fetchResource: currentToken => listVideos(currentToken) })
    await advance(0)
    resolveReload(respond(running))
    await act(async () => {
      await pending
    })

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls.map(([url, options]) => [url, options.headers.Authorization])).toEqual([
      [expect.stringMatching(VIDEOS_URL_RE), AUTHORIZATION],
      [expect.stringMatching(VIDEOS_URL_RE), AUTHORIZATION],
      [expect.stringMatching(VIDEOS_URL_RE), AUTHORIZATION],
    ])
    expect(result.current.data).toEqual(other)
  })

  it('does not fetch without a token', async () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() => {
      return usePolledResource(listVideos, { token: null, intervalMs: INTERVAL_MS, shouldPoll: isRunning })
    })

    await advance(INTERVAL_MS)

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(true)
  })
})
