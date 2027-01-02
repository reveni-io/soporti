import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRunNow } from './useRunNow.js'
import { FLOW_SCHEDULE_BLOCK, FLOW_ZENDESK_TICKETS_BLOCK } from '../../../../../constants.js'

const RUNS_URL_RE = /\/api\/flows\/3\/runs$/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useRunNow', () => {
  it('waits for a ticket before a flow that starts from one can run, and runs it with that ticket', async () => {
    const onStarted = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 8 } }, 202))

    const flow = { id: 3, graph: { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, values: {} }], lines: [] } }

    const { result } = renderHook(() => useRunNow({ flow, token: 'tok', onLogout: vi.fn(), onStarted }))

    expect(result.current.needsTicket).toBe(true)
    expect(result.current.canStart).toBe(false)

    await act(() => result.current.setTicket(' 123 '))

    expect(result.current.canStart).toBe(true)

    await act(() => result.current.handleStart())

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(RUNS_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ ticket: '123' })
    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(onStarted).toHaveBeenCalledWith({ id: 8 })
    expect(result.current.ticket).toBe('')
  })

  it('says why the run did not start, clears it on the next try, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    const onStarted = vi.fn()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'The flow is not ready.' }, 422))
      .mockResolvedValueOnce(respond({ error: 'Unauthorized' }, 401))

    const flow = { id: 4, graph: { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK, values: {} }], lines: [] } }

    const { result } = renderHook(() => useRunNow({ flow, token: 'tok', onLogout, onStarted }))

    expect(result.current.canStart).toBe(true)

    await act(() => result.current.handleStart())

    expect(result.current.error).toBe('The flow is not ready.')
    expect(result.current.isStarting).toBe(false)

    await act(() => result.current.handleStart())

    expect(result.current.error).toBeNull()
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(onStarted).not.toHaveBeenCalled()
  })
})
