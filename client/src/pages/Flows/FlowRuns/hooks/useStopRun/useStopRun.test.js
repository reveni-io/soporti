import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useStopRun } from './useStopRun.js'
import {
  CONFLICT_STATUS,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
} from '../../../../../constants.js'

const STOP_URL_RE = /\/api\/flows\/3\/runs\/9\/stop$/
const STOP_REQUEST = { method: 'POST', headers: { Authorization: 'Bearer tok' } }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useStopRun', () => {
  it('offers to stop only a run that is running or waiting, and never a test', () => {
    const { result, rerender } = renderHook(({ run }) => useStopRun({ flowId: 3, run, token: 'tok' }), {
      initialProps: { run: { id: 9, status: FLOW_RUN_RUNNING, isTest: false } },
    })

    expect(result.current.canStop).toBe(true)

    rerender({ run: { id: 9, status: FLOW_RUN_WAITING, isTest: false } })

    expect(result.current.canStop).toBe(true)

    rerender({ run: { id: 9, status: FLOW_RUN_WAITING, isTest: true } })

    expect(result.current.canStop).toBe(false)

    for (const status of [FLOW_RUN_DONE, FLOW_RUN_STOPPED, FLOW_RUN_FAILED]) {
      rerender({ run: { id: 9, status, isTest: false } })

      expect(result.current.canStop).toBe(false)
    }
  })

  it('stops the run and reloads the runs so it shows as stopped', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 9, status: FLOW_RUN_STOPPED } }))

    const onStopped = vi.fn()

    const { result } = renderHook(() => {
      return useStopRun({ flowId: 3, run: { id: 9, status: FLOW_RUN_WAITING }, token: 'tok', onStopped })
    })

    await act(() => result.current.handleStop())

    expect(onStopped).toHaveBeenCalledTimes(1)
    expect(onStopped).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
    expect(result.current.isStopping).toBe(false)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(STOP_URL_RE), STOP_REQUEST)
  })

  it('keeps the button busy until the runs are reloaded', async () => {
    let finishReload

    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 9, status: FLOW_RUN_STOPPED } }))

    const onStopped = vi.fn(() => new Promise(resolve => (finishReload = resolve)))

    const { result } = renderHook(() => {
      return useStopRun({ flowId: 3, run: { id: 9, status: FLOW_RUN_RUNNING }, token: 'tok', onStopped })
    })

    let stopping

    act(() => {
      stopping = result.current.handleStop()
    })

    await vi.waitFor(() => expect(onStopped).toHaveBeenCalledTimes(1))

    expect(result.current.isStopping).toBe(true)

    await act(async () => {
      finishReload()
      await stopping
    })

    expect(result.current.isStopping).toBe(false)
  })

  it('reloads the runs without an error when the run had already ended', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'This run has already ended.' }, CONFLICT_STATUS))

    const onStopped = vi.fn()

    const { result } = renderHook(() => {
      return useStopRun({ flowId: 3, run: { id: 9, status: FLOW_RUN_RUNNING }, token: 'tok', onStopped })
    })

    await act(() => result.current.handleStop())

    expect(onStopped).toHaveBeenCalledTimes(1)
    expect(onStopped).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(STOP_URL_RE), STOP_REQUEST)
  })

  it('says why the run could not be stopped, and logs out on 401 without reloading', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to stop the run.' }, 500))
      .mockResolvedValueOnce(respond({ error: 'Expired.' }, 401))

    const onStopped = vi.fn()
    const onLogout = vi.fn()

    const { result } = renderHook(() => {
      return useStopRun({ flowId: 3, run: { id: 9, status: FLOW_RUN_RUNNING }, token: 'tok', onLogout, onStopped })
    })

    await act(() => result.current.handleStop())

    expect(result.current.error).toBe('Failed to stop the run.')

    await act(() => result.current.handleStop())

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(onStopped).not.toHaveBeenCalled()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(STOP_URL_RE), STOP_REQUEST)
  })
})
