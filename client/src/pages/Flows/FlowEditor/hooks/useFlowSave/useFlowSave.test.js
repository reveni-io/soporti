import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFlowSave } from './useFlowSave.js'

const SAVE_DELAY_MS = 700
const FLOW_URL_RE = /\/api\/flows\/3$/
const GRAPH = { blocks: [], lines: [] }
const FIRST = { initialProps: { draft: { name: 'Triage', graph: GRAPH } } }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useFlowSave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('saves a change after a short pause and hands back what the server stored', async () => {
    const onSaved = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))
    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved }),
      FIRST
    )

    expect(result.current).toMatchObject({ isSaving: false, error: null })

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })

    expect(result.current.isSaving).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      headers: { Authorization: 'Bearer tok' },
      body: JSON.stringify({ name: 'Triage tickets', graph: GRAPH }),
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, enabled: false })
    expect(result.current).toMatchObject({ isSaving: false, error: null })
  })

  it('says saved again when a change is undone before the pause ends, without saving', async () => {
    global.fetch = vi.fn()
    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn() }),
      FIRST
    )

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    rerender(FIRST.initialProps)
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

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
    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved }),
      FIRST
    )

    rerender({ draft: { name: 'Second', graph: GRAPH } })
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))
    rerender(FIRST.initialProps)
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(global.fetch).toHaveBeenCalledTimes(1)

    await act(async () => release(respond({ flow: { id: 3, name: 'Second' } })))
    await act(() => vi.advanceTimersByTimeAsync(0))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).name)).toEqual(['Second', 'Triage'])
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith({ id: 3, name: 'Triage' })
    expect(result.current.isSaving).toBe(false)
  })

  it('keeps saying it is saving when a change comes in while a save is on its way', async () => {
    let release
    global.fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
      .mockImplementation(async (_url, options) => respond({ flow: { id: 3, name: JSON.parse(options.body).name } }))
    const { result, rerender } = renderHook(({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft }), FIRST)

    rerender({ draft: { name: 'Second', graph: GRAPH } })
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))
    rerender({ draft: { name: 'Third', graph: GRAPH } })
    await act(async () => release(respond({ flow: { id: 3, name: 'Second' } })))

    expect(result.current.isSaving).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(result.current.isSaving).toBe(false)
    expect(global.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).name)).toEqual(['Second', 'Third'])
  })

  it('saves the change right away when asked, before the pause ends', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3, enabled: false } }))
    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn() }),
      FIRST
    )

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    await act(() => result.current.flush())

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1].body).toBe(JSON.stringify({ name: 'Triage tickets', graph: GRAPH }))
  })

  it('says why a change was not saved, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'The flow needs a name of up to 80 characters.' }, 400))
      .mockResolvedValueOnce(respond({ error: 'Unauthorized' }, 401))
    const { result, rerender } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      FIRST
    )

    rerender({ draft: { name: '', graph: GRAPH } })
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(result.current.error).toBe('The flow needs a name of up to 80 characters.')

    rerender({ draft: { name: 'T', graph: GRAPH } })
    await act(() => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })

  it('saves what is left when the editor closes before the pause ends', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))
    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn() }),
      FIRST
    )

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    unmount()

    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(global.fetch.mock.calls[0][1].body).toBe(JSON.stringify({ name: 'Triage tickets', graph: GRAPH }))
  })

  it('logs out when the session is gone on the save made as the editor closes', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))
    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn(), onLogout }),
      FIRST
    )

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    unmount()

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })
})
