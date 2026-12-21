import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFlowSave } from './useFlowSave.js'

const GRAPH = { blocks: [], lines: [] }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

const FIRST = { initialProps: { draft: { name: 'Triage', graph: GRAPH } } }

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

    expect(result.current).toEqual({ isSaving: false, error: null })
    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    expect(result.current.isSaving).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(700))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ name: 'Triage tickets', graph: GRAPH }),
    })
    expect(onSaved).toHaveBeenCalledWith({ id: 3, enabled: false })
    expect(result.current).toEqual({ isSaving: false, error: null })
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
    await act(() => vi.advanceTimersByTimeAsync(700))
    expect(result.current.error).toBe('The flow needs a name of up to 80 characters.')

    rerender({ draft: { name: 'T', graph: GRAPH } })
    await act(() => vi.advanceTimersByTimeAsync(700))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('saves what is left when the editor closes before the pause ends', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 3 } }))
    const { rerender, unmount } = renderHook(
      ({ draft }) => useFlowSave({ token: 'tok', flowId: 3, draft, onSaved: vi.fn() }),
      FIRST
    )

    rerender({ draft: { name: 'Triage tickets', graph: GRAPH } })
    unmount()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][1].body).toBe(JSON.stringify({ name: 'Triage tickets', graph: GRAPH }))
  })
})
