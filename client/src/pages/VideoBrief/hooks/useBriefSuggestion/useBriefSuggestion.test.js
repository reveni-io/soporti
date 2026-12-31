import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useBriefSuggestion } from './useBriefSuggestion.js'

const SUGGESTION = { fields: { format: '9:16' }, candidates: [] }
const TYPING_PAUSE_MS = 800

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function requestedIdeas() {
  return global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).idea)
}

beforeEach(() => {
  vi.useFakeTimers()
  global.fetch = vi.fn().mockResolvedValue(respond({ suggestion: SUGGESTION }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useBriefSuggestion', () => {
  it('asks for the brief once the typing stops and hands over what it deduced', async () => {
    const onSuggestion = vi.fn()
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout: vi.fn(), onSuggestion }))

    act(() => result.current.request('A vertical tour'))
    act(() => result.current.request('A vertical tour of the reports page'))

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.isPending).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(requestedIdeas()).toEqual(['A vertical tour of the reports page'])
    expect(global.fetch.mock.calls[0][0]).toBe('/api/videos/brief-suggestion')
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(onSuggestion).toHaveBeenCalledTimes(1)
    expect(onSuggestion).toHaveBeenCalledWith(SUGGESTION)
    expect(result.current.isPending).toBe(false)
  })

  it('asks right away when told to and cancels the request a newer text replaces', async () => {
    global.fetch.mockReturnValueOnce(new Promise(() => {}))

    const onSuggestion = vi.fn()
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout: vi.fn(), onSuggestion }))

    act(() => result.current.request('https://example.com/a', { isImmediate: true }))

    expect(requestedIdeas()).toEqual(['https://example.com/a'])

    act(() => result.current.request('https://example.com/b', { isImmediate: true }))
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(true)
    expect(requestedIdeas()).toEqual(['https://example.com/a', 'https://example.com/b'])
    expect(onSuggestion).toHaveBeenCalledTimes(1)
    expect(onSuggestion).toHaveBeenCalledWith(SUGGESTION)
  })

  it('asks for nothing when the text is emptied, and says nothing is deduced from it', async () => {
    const onSuggestion = vi.fn()
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout: vi.fn(), onSuggestion }))

    act(() => result.current.request('A tour'))
    act(() => result.current.request('   '))
    await act(() => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS))

    expect(global.fetch).not.toHaveBeenCalled()
    expect(result.current.isPending).toBe(false)
    expect(onSuggestion).toHaveBeenCalledTimes(1)
    expect(onSuggestion).toHaveBeenCalledWith(null)
  })

  it('settles by asking at once for a text still waiting for the pause', async () => {
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout: vi.fn(), onSuggestion: vi.fn() }))

    act(() => result.current.request('A tour'))

    let settled

    await act(async () => {
      settled = await result.current.settle()
    })

    expect(settled).toEqual(SUGGESTION)
    expect(requestedIdeas()).toEqual(['A tour'])
  })

  it('settles with nothing when the deduction fails, so the form keeps working by hand', async () => {
    global.fetch.mockResolvedValue(respond({ error: 'Failed to fill in the brief.' }, 500))

    const onSuggestion = vi.fn()
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout: vi.fn(), onSuggestion }))

    act(() => result.current.request('A tour'))

    let settled

    await act(async () => {
      settled = await result.current.settle()
    })

    expect(settled).toBeNull()
    expect(onSuggestion).toHaveBeenCalledTimes(1)
    expect(onSuggestion).toHaveBeenCalledWith(null)
  })

  it('logs out when the session has expired', async () => {
    global.fetch.mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    const onLogout = vi.fn()
    const { result } = renderHook(() => useBriefSuggestion({ token: 'tok', onLogout, onSuggestion: vi.fn() }))

    act(() => result.current.request('A tour', { isImmediate: true }))
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })
})
