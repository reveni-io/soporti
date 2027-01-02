import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { idleReviewActivityFixture } from '../../__fixtures__/review-activity.js'
import { useReviewList } from './useReviewList.js'

const CLOCK_AHEAD_MS = 60_000
const POLL_INTERVAL_MS = 5000
const ACTIVITY_PATH = '/api/admin/reviews/activity'
const LIST_PATH = '/api/admin/reviews'
const OPEN_FIRST_PAGE = 'tab=open&page=1'
const CLOSED_FIRST_PAGE = 'tab=closed&page=1'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function listBody(fields) {
  return { pullRequests: [], counts: { open: 45, closed: 3, all: 48 }, total: 45, page: 1, pageSize: 20, ...fields }
}

function routeFetch(list) {
  return vi.fn(async url => {
    if (url.includes(ACTIVITY_PATH)) {
      return respond({ now: new Date(Date.now() + CLOCK_AHEAD_MS).toISOString(), ...idleReviewActivityFixture })
    }

    return respond(await list(url))
  })
}

function listUrls() {
  return global.fetch.mock.calls.map(([url]) => url).filter(url => !url.includes(ACTIVITY_PATH))
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useReviewList', () => {
  it('loads the open tab from its first page with what runs and how far the server clock is', async () => {
    global.fetch = routeFetch(() => listBody())

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.filters).toEqual({ tab: 'open', page: 1, query: '', repo: '', severity: '' })
    expect(result.current.isFiltered).toBe(false)
    expect(result.current.data.list.total).toBe(45)
    expect(result.current.data.activity.running).toEqual([])
    expect(Math.abs(result.current.data.clockOffsetMs - CLOCK_AHEAD_MS)).toBeLessThan(1000)
    expect(listUrls()).toHaveLength(1)
    expect(listUrls()[0]).toContain(`${LIST_PATH}?${OPEN_FIRST_PAGE}`)
  })

  it('says it is updating while the picked tab loads and starts it from its first page', async () => {
    const closed = {}

    global.fetch = routeFetch(url => {
      if (!url.includes('tab=closed')) return listBody()

      return new Promise(resolve => {
        closed.resolve = () => resolve(listBody({ total: 3 }))
      })
    })

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setPage(2))

    await waitFor(() => expect(result.current.isUpdating).toBe(false))

    act(() => result.current.selectTab('closed'))

    expect(result.current.filters.tab).toBe('closed')
    expect(result.current.isUpdating).toBe(true)

    await waitFor(() => expect(listUrls()).toHaveLength(3))

    expect(listUrls()[2]).toContain(CLOSED_FIRST_PAGE)

    await act(async () => closed.resolve())

    expect(result.current.isUpdating).toBe(false)
    expect(result.current.data.list.total).toBe(3)
  })

  it('searches once the typing stops, from the first page, and says the list is filtered', async () => {
    global.fetch = routeFetch(() => listBody())

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setPage(2))

    await waitFor(() => expect(listUrls()).toHaveLength(2))

    act(() => result.current.setSearch('  refund '))

    expect(result.current.search).toBe('  refund ')
    expect(result.current.filters.query).toBe('')

    await waitFor(() => expect(listUrls()).toHaveLength(3))

    expect(listUrls()[2]).toContain(`${OPEN_FIRST_PAGE}&q=refund`)

    await waitFor(() => expect(result.current.isFiltered).toBe(true))
  })

  it('asks for the severity picked from the first page, says the list is filtered and asks for all again when cleared', async () => {
    global.fetch = routeFetch(() => listBody())

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setPage(2))

    await waitFor(() => expect(listUrls()).toHaveLength(2))

    act(() => result.current.selectSeverity('critical'))

    await waitFor(() => expect(result.current.isFiltered).toBe(true))

    act(() => result.current.selectSeverity(''))

    await waitFor(() => expect(result.current.isFiltered).toBe(false))

    expect(listUrls()).toHaveLength(4)
    expect(listUrls()[2]).toContain(`${OPEN_FIRST_PAGE}&severity=critical`)
    expect(listUrls()[3]).toMatch(new RegExp(`${OPEN_FIRST_PAGE}$`))
  })

  it('stays on the page it is on, without asking again, when the tab already shown is picked', async () => {
    global.fetch = routeFetch(() => listBody())

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setPage(2))

    await waitFor(() => expect(listUrls()).toHaveLength(2))
    await waitFor(() => expect(result.current.isUpdating).toBe(false))

    act(() => result.current.selectTab('open'))

    expect(result.current.isUpdating).toBe(false)
    expect(listUrls()).toHaveLength(2)
    expect(listUrls()[1]).toContain('tab=open&page=2')
  })

  it('keeps polling while a listed review is still queued or running, though nothing runs or waits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const running = { id: 1, repoFullName: 'acme/shop', prNumber: 1284, review: { id: 31, status: 'running' } }

    global.fetch = routeFetch(() => listBody({ pullRequests: [running] }))

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    })

    expect(listUrls()).toHaveLength(2)
    expect(listUrls()[1]).toContain(OPEN_FIRST_PAGE)
  })

  it('stops polling when nothing runs, waits or shows as live in the list', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const reviewed = { id: 1, repoFullName: 'acme/shop', prNumber: 1284, review: { id: 31, status: 'done' } }

    global.fetch = routeFetch(() => listBody({ pullRequests: [reviewed] }))

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3)
    })

    expect(listUrls()).toHaveLength(1)
    expect(listUrls()[0]).toContain(OPEN_FIRST_PAGE)
  })

  it('tries the first load again after it failed and keeps what the next try brings', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const lists = [respond({ error: 'The list is not available.' }, 500)]

    global.fetch = vi.fn(async url => {
      if (url.includes(ACTIVITY_PATH)) {
        return respond({ now: new Date().toISOString(), ...idleReviewActivityFixture })
      }

      return lists.shift() ?? respond(listBody())
    })

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.error).toBe('The list is not available.'))

    expect(result.current.data).toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    })

    expect(result.current.error).toBeNull()
    expect(result.current.data.list.total).toBe(45)
    expect(listUrls()).toHaveLength(2)
    expect(listUrls()[1]).toContain(`${LIST_PATH}?${OPEN_FIRST_PAGE}`)
  })

  it('goes back to the last page when the list got shorter than the page it is on', async () => {
    const totals = [45, 10]

    global.fetch = routeFetch(() => listBody({ total: totals.shift() ?? 10 }))

    const { result } = renderHook(() => useReviewList({ token: 'tok', onLogout: vi.fn() }))

    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.setPage(3))

    await waitFor(() => expect(listUrls()).toHaveLength(3))

    expect(listUrls()[1]).toContain('tab=open&page=3')
    expect(listUrls()[2]).toContain(OPEN_FIRST_PAGE)
  })
})
