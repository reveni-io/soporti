import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleActions } from './useScheduleActions.js'

const SCHEDULE = { id: 3, paused: false, isOwner: false, ownerName: 'Ana' }

function respond(body = {}, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue(respond())
})

describe('useScheduleActions', () => {
  it('runs the scheduled query now and reloads the list', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() =>
      useScheduleActions({ token: 'tok', schedule: SCHEDULE, onLogout: vi.fn(), onChanged })
    )

    await act(async () => {
      await result.current.runNow()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/schedules/3/run')
    expect(options.method).toBe('POST')
    expect(onChanged).toHaveBeenCalledTimes(1)
    expect(result.current.pending).toBeNull()
  })

  it('pauses an active scheduled query and reloads the list', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() =>
      useScheduleActions({ token: 'tok', schedule: SCHEDULE, onLogout: vi.fn(), onChanged })
    )

    await act(async () => {
      await result.current.togglePaused()
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/schedules/3')
    expect(options.method).toBe('PATCH')
    expect(JSON.parse(options.body)).toEqual({ paused: true })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('performs an action without reloading the list when asked to', async () => {
    const onChanged = vi.fn()
    const request = vi.fn().mockResolvedValue()
    const { result } = renderHook(() =>
      useScheduleActions({ token: 'tok', schedule: SCHEDULE, onLogout: vi.fn(), onChanged })
    )

    let isDone
    await act(async () => {
      isDone = await result.current.perform('delete', request, { reload: false })
    })

    expect(isDone).toBe(true)
    expect(request).toHaveBeenCalledTimes(1)
    expect(onChanged).not.toHaveBeenCalled()
    expect(result.current.pending).toBeNull()
  })

  it('exposes the error of a failed action without reloading', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'This scheduled query is already running.' }, 409))
    const onChanged = vi.fn()
    const { result } = renderHook(() =>
      useScheduleActions({ token: 'tok', schedule: SCHEDULE, onLogout: vi.fn(), onChanged })
    )

    await act(async () => {
      await result.current.runNow()
    })

    expect(result.current.error).toBe('This scheduled query is already running.')
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('logs out on a 401', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()
    const { result } = renderHook(() =>
      useScheduleActions({ token: 'tok', schedule: SCHEDULE, onLogout, onChanged: vi.fn() })
    )

    await act(async () => {
      await result.current.togglePaused()
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })
})
