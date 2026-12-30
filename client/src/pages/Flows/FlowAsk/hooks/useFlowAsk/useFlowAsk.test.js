import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowAsk } from './useFlowAsk.js'

describe('useFlowAsk', () => {
  it('loads one question and takes the answered one in its place', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ask: { id: 5 } }) })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowAsk('tok', 5, onLogout))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.ask).toEqual({ id: 5 }))

    act(() => result.current.setAsk({ id: 5, answer: { port: 'yes' } }))

    expect(result.current.ask).toEqual({ id: 5, answer: { port: 'yes' } })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flow-asks\/5$/)
  })
})
