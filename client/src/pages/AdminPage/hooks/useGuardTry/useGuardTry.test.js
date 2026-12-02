import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useGuardTry } from './useGuardTry.js'

const SET = { minConfidence: null, timeoutSeconds: 30, dailyLimit: 0, questions: [] }

describe('useGuardTry', () => {
  it('runs a try and keeps its result, clearing the previous one first', async () => {
    const result = { minConfidence: null, rows: [] }
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => result })

    const { result: hook } = renderHook(() => useGuardTry('tok', 'guard-0a1b2c3d', vi.fn()))
    await act(() => hook.current.run({ set: SET, text: 'Hi' }))

    expect(hook.current).toMatchObject({ result, running: false, error: null })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/admin/config/jev/documents/guard-0a1b2c3d/try')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ set: SET, text: 'Hi' })
  })

  it('keeps the error of a failed try with no result', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: 'Jev is down.' }) })

    const { result: hook } = renderHook(() => useGuardTry('tok', 'legal', vi.fn()))
    await act(() => hook.current.run({ set: SET, text: 'Hi' }))

    expect(hook.current).toMatchObject({ result: null, running: false, error: 'Jev is down.' })
  })
})
