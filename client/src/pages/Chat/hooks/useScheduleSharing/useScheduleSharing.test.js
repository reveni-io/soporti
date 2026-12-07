import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useScheduleSharing } from './useScheduleSharing.js'

const PEOPLE = [
  { id: 4, name: 'Ana', email: 'ana@x.io' },
  { id: 7, name: 'Bruno', email: 'bruno@x.io' },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serve({ saveStatus = 200, saveBody = {} } = {}) {
  global.fetch = vi.fn(async (url, options) => {
    if (options.method === 'PUT') return respond(saveBody, saveStatus)
    return respond({ people: PEOPLE, sharedWith: [7] })
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
  serve()
})

describe('useScheduleSharing', () => {
  it('loads the people and who the query is already shared with', async () => {
    const { result } = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() }))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.people).toEqual(PEOPLE)
    expect(result.current.selectedIds).toEqual([7])
    expect(result.current.isChanged).toBe(false)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/schedules/3/sharing')
  })

  it('ticks and unticks people, and is unchanged again after toggling back', async () => {
    const { result } = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.toggle(4))
    expect(result.current.selectedIds).toEqual([7, 4])
    expect(result.current.isChanged).toBe(true)

    act(() => result.current.toggle(7))
    expect(result.current.selectedIds).toEqual([4])

    act(() => result.current.toggle(7))
    act(() => result.current.toggle(4))
    expect(result.current.selectedIds).toEqual([7])
    expect(result.current.isChanged).toBe(false)
  })

  it('saves the ticked people and resolves true', async () => {
    const { result } = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    act(() => result.current.toggle(4))

    let isSaved
    await act(async () => {
      isSaved = await result.current.save()
    })

    expect(isSaved).toBe(true)
    const puts = global.fetch.mock.calls.filter(([, options]) => options.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(puts[0][0]).toBe('/api/schedules/3/sharing')
    expect(JSON.parse(puts[0][1].body)).toEqual({ userIds: [7, 4] })
  })

  it('exposes the error of a failed save and resolves false', async () => {
    serve({ saveStatus: 400, saveBody: { error: 'You can only share with people who have a Soporti account.' } })
    const { result } = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() }))
    await waitFor(() => expect(result.current.loading).toBe(false))

    let isSaved
    await act(async () => {
      isSaved = await result.current.save()
    })

    expect(isSaved).toBe(false)
    expect(result.current.saveError).toBe('You can only share with people who have a Soporti account.')
  })

  it('shows the error when the people cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 500))

    const { result } = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.error).toBe('Failed to load the people'))
    expect(result.current.loading).toBe(false)
  })

  it('logs out on a 401 when loading and when saving', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))
    renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout }))
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))

    serve({ saveStatus: 401 })
    const saving = renderHook(() => useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout }))
    await waitFor(() => expect(saving.result.current.loading).toBe(false))
    await act(async () => {
      await saving.result.current.save()
    })

    expect(onLogout).toHaveBeenCalledTimes(2)
    expect(saving.result.current.saveError).toBeNull()
  })

  it('ignores the people that arrive after it is unmounted', async () => {
    let resolve
    global.fetch = vi.fn().mockReturnValue(new Promise(done => (resolve = done)))

    const { result, unmount } = renderHook(() =>
      useScheduleSharing({ token: 'tok', scheduleId: 3, onLogout: vi.fn() })
    )
    unmount()
    resolve(respond({ people: PEOPLE, sharedWith: [7] }))
    await Promise.resolve()

    expect(result.current.loading).toBe(true)
    expect(result.current.people).toEqual([])
  })
})
