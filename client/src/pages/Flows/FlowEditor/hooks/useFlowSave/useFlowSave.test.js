import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  CONFLICT_STATUS,
  FLOW_AGENT_BLOCK,
  FLOW_KEEPALIVE_MAX_BYTES,
  FLOW_SAVE_DELAY_MS,
} from '../../../../../constants.js'
import { forgetUnsavedDraft, keepUnsavedDraft, restoreUnsavedDraft } from '../../unsaved-drafts.js'
import { useFlowSave } from './useFlowSave.js'

const FLOW_URL_RE = /\/api\/flows\/3$/

const OVER_KEEPALIVE_LIMIT = FLOW_KEEPALIVE_MAX_BYTES + 1

const TOKEN = 'tok'
const AUTHORIZATION = `Bearer ${TOKEN}`

const OPENED_AT = '2027-01-02T09:00:00.000Z'
const SAVED_AT = '2027-01-02T09:01:00.000Z'

const SAVED_ELSEWHERE =
  'This flow was saved from another tab or device at the same time. Reload the page to see that version, or make another change here to replace it.'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useFlowSave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    forgetUnsavedDraft(3)
  })

  it('saves a change after a short pause and hands back what the server stored', async () => {
    const onSaved = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))

    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    expect(result.current).toMatchObject({ isSaving: false, error: null })

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    expect(result.current.isSaving).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      headers: { Authorization: AUTHORIZATION },
      body: JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } }),
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, enabled: false }, { isTurnedOff: false })
    expect(result.current).toMatchObject({ isSaving: false, error: null })
  })

  it('says saved again when a change is undone before the pause ends, without saving', async () => {
    global.fetch = vi.fn()

    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })
    rerender({ draft: { name: 'Triage', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current.isSaving).toBe(false)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('saves one change at a time and ends with the last one, also when it goes back to what was saved', async () => {
    let release
    const onSaved = vi.fn()

    global.fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
      .mockImplementation(async (_url, options) => respond({ flow: { id: 3, name: JSON.parse(options.body).name } }))

    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: { name: 'Second', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    rerender({ draft: { name: 'Triage', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(async () => release(respond({ flow: { id: 3, name: 'Second' }, turnedOff: true })))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).name)).toEqual(['Second', 'Triage'])
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(Array(2).fill(expect.stringMatching(FLOW_URL_RE)))
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, name: 'Triage' }, { isTurnedOff: true })
    expect(result.current.isSaving).toBe(false)
  })

  it('hands back the flow an earlier save turned off even when the next save in the same run fails', async () => {
    let release
    const onSaved = vi.fn()

    global.fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
      .mockResolvedValueOnce(respond({ error: 'Failed to update the flow.' }, 500))

    const { rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: { name: 'Second', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    rerender({ draft: { name: 'Third', graph: { blocks: [], lines: [] } } })

    await act(async () => release(respond({ flow: { id: 3, name: 'Second', enabled: false }, turnedOff: true })))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ name: 'Second', graph: { blocks: [], lines: [] } }),
    })
    expect(global.fetch.mock.calls[1][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[1][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ name: 'Third', graph: { blocks: [], lines: [] } }),
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, name: 'Second', enabled: false }, { isTurnedOff: true })
  })

  it('keeps saying it is saving when a change comes in while a save is on its way, until that change is saved too', async () => {
    let release
    let releaseThird

    global.fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
      .mockImplementationOnce(() => new Promise(resolve => (releaseThird = resolve)))

    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: { name: 'Second', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    rerender({ draft: { name: 'Third', graph: { blocks: [], lines: [] } } })

    await act(async () => release(respond({ flow: { id: 3, name: 'Second' } })))

    expect(result.current.isSaving).toBe(true)

    await act(async () => releaseThird(respond({ flow: { id: 3, name: 'Third' } })))

    expect(result.current.isSaving).toBe(false)

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current.isSaving).toBe(false)
    expect(global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).name)).toEqual(['Second', 'Third'])
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual(Array(2).fill(expect.stringMatching(FLOW_URL_RE)))
  })

  it('saves the change right away when asked, before the pause ends', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))

    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    await act(() => result.current.flush())

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1].body).toBe(
      JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } })
    )
  })

  it('stops saying a change was not saved once a save asked for right away writes it', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to save the flow.' }, 500))
      .mockResolvedValueOnce(respond({ flow: { id: 3, name: 'Triage tickets' } }))

    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current.error).toBe('Failed to save the flow.')

    await act(() => result.current.flush())

    expect(result.current).toMatchObject({ isSaving: false, error: null })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[1][1].body).toBe(
      JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } })
    )
  })

  it('says a change was not saved when the server kept a save made elsewhere, and leaves that version alone until the next change', async () => {
    const onSaved = vi.fn()
    const refused = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }
    const next = { name: 'Triage all tickets', graph: { blocks: [], lines: [] } }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: SAVED_ELSEWHERE }, CONFLICT_STATUS))
      .mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))

    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: refused })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current).toMatchObject({ isSaving: false, error: SAVED_ELSEWHERE })
    expect(onSaved).not.toHaveBeenCalled()

    window.dispatchEvent(new Event('pagehide'))
    await act(async () => {
      await expect(result.current.flush()).rejects.toThrow(SAVED_ELSEWHERE)
    })

    expect(result.current).toMatchObject({ isSaving: false, error: SAVED_ELSEWHERE })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(refused) })

    rerender({ draft: next })
    rerender({ draft: refused })

    expect(result.current).toMatchObject({ isSaving: false, error: SAVED_ELSEWHERE })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current).toMatchObject({ isSaving: false, error: SAVED_ELSEWHERE })
    expect(global.fetch).toHaveBeenCalledTimes(1)

    rerender({ draft: next })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current).toMatchObject({ isSaving: false, error: null })

    rerender({ draft: refused })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls.slice(1).map(([url, options]) => [url, options.body])).toEqual([
      [expect.stringMatching(FLOW_URL_RE), JSON.stringify(next)],
      [expect.stringMatching(FLOW_URL_RE), JSON.stringify(refused)],
    ])
    expect(result.current).toMatchObject({ isSaving: false, error: null })
  })

  it('saves the flow as it was when the change the server refused is undone, since the server now holds the other version', async () => {
    const before = { name: 'Triage', graph: { blocks: [], lines: [] } }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: SAVED_ELSEWHERE }, CONFLICT_STATUS))
      .mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))

    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: before } }
    )

    const refused = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    rerender({ draft: refused })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    rerender({ draft: before })

    expect(result.current).toMatchObject({ isSaving: true, error: null })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(refused) })
    expect(global.fetch.mock.calls[1][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[1][1].body).toBe(JSON.stringify(before))
    expect(result.current).toMatchObject({ isSaving: false, error: null })
  })

  it('sends nothing and keeps nothing when the editor closes on the change the server refused', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: SAVED_ELSEWHERE }, CONFLICT_STATUS))

    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    unmount()

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } }),
    })
    expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
  })

  it('forgets a change kept from a failed save when the server refuses it, so the flow opens as it is stored', async () => {
    const kept = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    keepUnsavedDraft(3, kept)
    global.fetch = vi.fn().mockResolvedValue(respond({ error: SAVED_ELSEWHERE }, CONFLICT_STATUS))

    const { result } = renderHook(() => {
      return useFlowSave({ token: TOKEN, flowId: 3, draft: kept, isUnsaved: true, onSaved: vi.fn() })
    })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(kept) })
    expect(result.current).toMatchObject({ isSaving: false, error: SAVED_ELSEWHERE })
    expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
  })

  it('saves a change made while the save the server refused was on its way', async () => {
    const onSaved = vi.fn()
    const later = { name: 'Triage all tickets', graph: { blocks: [], lines: [] } }
    let answerRefused

    global.fetch = vi
      .fn()
      .mockReturnValueOnce(new Promise(resolve => (answerRefused = resolve)))
      .mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))

    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    const refused = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    rerender({ draft: refused })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    rerender({ draft: later })

    await act(async () => {
      answerRefused(respond({ error: SAVED_ELSEWHERE }, CONFLICT_STATUS))
      await vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS)
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(refused) })
    expect(global.fetch.mock.calls[1][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[1][1].body).toBe(JSON.stringify(later))
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, enabled: false }, { isTurnedOff: false })
    expect(result.current).toMatchObject({ isSaving: false, error: null })
  })

  it('says why a change was not saved, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'The flow needs a name of up to 80 characters.' }, 400))
      .mockResolvedValueOnce(respond({ error: 'Unauthorized' }, 401))

    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: '', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(result.current.error).toBe('The flow needs a name of up to 80 characters.')

    rerender({ draft: { name: 'T', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch.mock.calls.map(([url, options]) => [url, options.body])).toEqual([
      [expect.stringMatching(FLOW_URL_RE), JSON.stringify({ name: '', graph: { blocks: [], lines: [] } })],
      [expect.stringMatching(FLOW_URL_RE), JSON.stringify({ name: 'T', graph: { blocks: [], lines: [] } })],
    ])
  })

  it('saves what is left when the editor closes before the pause ends', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))

    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    unmount()

    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT' })
    expect(global.fetch.mock.calls[0][1].body).toBe(
      JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } })
    )
  })

  it('saves the change still waiting for the pause with a request that outlives the page when the tab closes', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))

    const { rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    window.dispatchEvent(new Event('pagehide'))

    expect(global.fetch).not.toHaveBeenCalled()

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    window.dispatchEvent(new Event('pagehide'))
    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      keepalive: true,
      headers: { Authorization: AUTHORIZATION },
      body: JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } }),
    })
  })

  it('hands back the flow the save made on leaving got, so a page brought back with Back shows how the server left it', async () => {
    const onSaved = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3, enabled: false }, turnedOff: true }))

    const { rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    window.dispatchEvent(new Event('pagehide'))
    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', keepalive: true })
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).name).toBe('Triage tickets')
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, enabled: false }, { isTurnedOff: true })
  })

  it('logs out when the session is gone on the save made as the page is left', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    const { rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    window.dispatchEvent(new Event('pagehide'))
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', keepalive: true })
  })

  it('saves a flow too big for a request that outlives the page with an ordinary one when the tab closes', async () => {
    const graph = {
      blocks: [{ id: 'a', type: FLOW_AGENT_BLOCK, values: { prompt: 'x'.repeat(OVER_KEEPALIVE_LIMIT) } }],
      lines: [],
    }

    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))

    const { rerender } = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    rerender({ draft: { name: 'Triage', graph } })

    window.dispatchEvent(new Event('pagehide'))
    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ name: 'Triage', graph }),
    })
    expect(global.fetch.mock.calls[0][1]).not.toHaveProperty('keepalive')
  })

  it('logs out when the session is gone on a save the editor closed in the middle of', async () => {
    let release
    const onLogout = vi.fn()

    global.fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
      .mockResolvedValue(respond({ flow: { id: 3 } }))

    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    unmount()

    await act(async () => release(respond({ error: 'Unauthorized' }, 401)))

    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch.mock.calls.map(([url, options]) => [url, options.method, options.body])).toEqual(
      Array(2).fill([
        expect.stringMatching(FLOW_URL_RE),
        'PUT',
        JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } }),
      ])
    )
  })

  it('keeps the change that failed to save as the editor closed, saves it when the flow opens again and then forgets it', async () => {
    const before = { name: 'Triage', graph: { blocks: [], lines: [] } }
    const after = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'The server is down.' }, 500))

    const closing = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }), {
      initialProps: { draft: before },
    })

    closing.rerender({ draft: after })
    closing.unmount()

    await vi.waitFor(() => expect(restoreUnsavedDraft({ id: 3 })).toEqual(after))

    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))

    renderHook(() => useFlowSave({ token: TOKEN, flowId: 3, draft: after, isUnsaved: true, onSaved: vi.fn() }))

    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(after) })
    expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
  })

  it('keeps the change with the version of the flow its last save left, so it is not restored over a later save', async () => {
    const saved = { name: 'Triage', graph: { blocks: [], lines: [] } }
    const after = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ flow: { id: 3, savedAt: SAVED_AT } }))
      .mockResolvedValue(respond({ error: 'The server is down.' }, 500))

    const closing = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, savedAt: OPENED_AT, onSaved: vi.fn() }),
      { initialProps: { draft: { name: 'Triage old', graph: { blocks: [], lines: [] } } } }
    )

    closing.rerender({ draft: saved })
    await act(() => vi.advanceTimersByTimeAsync(FLOW_SAVE_DELAY_MS))
    closing.rerender({ draft: after })
    closing.unmount()

    await vi.waitFor(() => expect(restoreUnsavedDraft({ id: 3, savedAt: SAVED_AT })).toEqual(after))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(saved) })
    expect(global.fetch.mock.calls[1][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(after) })
    expect(restoreUnsavedDraft({ id: 3, savedAt: SAVED_AT })).toEqual(after)
    expect(restoreUnsavedDraft({ id: 3, savedAt: OPENED_AT })).toBeNull()
    expect(restoreUnsavedDraft({ id: 3, savedAt: SAVED_AT })).toBeNull()
  })

  it('keeps the change the server refused as invalid when the editor closes, so the flow opens with it to fix', async () => {
    const after = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

    global.fetch = vi
      .fn()
      .mockResolvedValue(respond({ error: '"Who answers" in "Ask" must be an email address.' }, 400))

    const closing = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }), {
      initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
    })

    closing.rerender({ draft: after })
    closing.unmount()

    await vi.waitFor(() => expect(restoreUnsavedDraft({ id: 3 })).toEqual(after))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(after) })
  })

  it.each([
    [403, 'Read-only while you act as someone else.'],
    [404, 'Flow not found.'],
  ])(
    'drops the change the server refused with %i as the editor closed, since no edit can get it saved',
    async (status, error) => {
      const after = { name: 'Triage tickets', graph: { blocks: [], lines: [] } }

      global.fetch = vi.fn().mockResolvedValue(respond({ error }, status))

      const closing = renderHook(({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn() }), {
        initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } },
      })

      closing.rerender({ draft: after })
      closing.unmount()

      await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))

      await act(() => vi.advanceTimersByTimeAsync(0))

      expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
      expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(after) })
      expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
    }
  )

  it('logs out when the session is gone on the save made as the editor closes', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: TOKEN, flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      { initialProps: { draft: { name: 'Triage', graph: { blocks: [], lines: [] } } } }
    )

    rerender({ draft: { name: 'Triage tickets', graph: { blocks: [], lines: [] } } })

    unmount()

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      headers: { Authorization: AUTHORIZATION },
      body: JSON.stringify({ name: 'Triage tickets', graph: { blocks: [], lines: [] } }),
    })
  })
})
