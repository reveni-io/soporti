import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useFlowAsk } from './useFlowAsk.js'
import { FLOW_YES_PORT } from '../../../../../constants.js'

const ASK_ID = 5
const ASK_URL_RE = new RegExp(`/api/flow-asks/${ASK_ID}$`)

describe('useFlowAsk', () => {
  it('loads one question and takes the answered one in its place', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ask: { id: ASK_ID } }) })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowAsk('tok', ASK_ID, onLogout))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.ask).toEqual({ id: ASK_ID }))

    await act(() => result.current.setAsk({ id: ASK_ID, answer: { port: FLOW_YES_PORT } }))

    expect(result.current.ask).toEqual({ id: ASK_ID, answer: { port: FLOW_YES_PORT } })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(ASK_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
