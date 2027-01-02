import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useAnswerAsk } from './useAnswerAsk.js'
import { CONFLICT_STATUS, FLOW_ASK_APPROVAL, FLOW_NO_PORT, FLOW_YES_PORT } from '../../../../constants.js'

const ASK_ID = 21
const ANSWER_URL = `/api/flow-asks/${ASK_ID}/answer`

const ANSWER_TEXT = 'Done within 30 days.'

const TOKEN = 'tok'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useAnswerAsk', () => {
  it('sends the answer and hands back the answered ask', async () => {
    const ask = { id: ASK_ID, kind: FLOW_ASK_APPROVAL, answer: { port: FLOW_YES_PORT, text: ANSWER_TEXT } }

    global.fetch = vi.fn().mockResolvedValue(respond({ ask }))

    const onAnswered = vi.fn()

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT, text: ANSWER_TEXT }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(ANSWER_URL)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
      answer: FLOW_YES_PORT,
      text: ANSWER_TEXT,
    })
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith(ask)
    expect(result.current.error).toBeNull()
  })

  it('is no longer sending once the answer is taken', async () => {
    const ask = { id: ASK_ID, kind: FLOW_ASK_APPROVAL, answer: { port: FLOW_YES_PORT } }

    global.fetch = vi.fn().mockResolvedValue(respond({ ask }))

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered: vi.fn() }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(result.current.isSending).toBe(false)
  })

  it('leaves out the text when it cannot change', async () => {
    const ask = { id: ASK_ID, kind: FLOW_ASK_APPROVAL, answer: { port: FLOW_YES_PORT, text: ANSWER_TEXT } }

    global.fetch = vi.fn().mockResolvedValue(respond({ ask }))

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered: vi.fn() }))

    await act(() => {
      return result.current.answer(ASK_ID, { port: FLOW_NO_PORT, text: ANSWER_TEXT, isEditable: false })
    })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ answer: FLOW_NO_PORT })
  })

  it('says why the answer was not taken and lets the person try again', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(respond({ error: 'This question already has an answer.' }, CONFLICT_STATUS))

    const onAnswered = vi.fn()

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(result.current).toMatchObject({ error: 'This question already has an answer.', isSending: false })
    expect(onAnswered).not.toHaveBeenCalled()
  })

  it('asks for the question again when it was already answered, and not on other failures', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'This question already has an answer.' }, CONFLICT_STATUS))
      .mockResolvedValueOnce(respond({ error: 'Failed to save your answer.' }, 500))

    const onStale = vi.fn()

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered: vi.fn(), onStale }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(result.current.error).toBe('Failed to save your answer.')
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('clears the last error when the person answers again', async () => {
    const ask = { id: ASK_ID, kind: FLOW_ASK_APPROVAL, answer: { port: FLOW_YES_PORT, text: ANSWER_TEXT } }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed to save the answer.' }, 500))
      .mockResolvedValueOnce(respond({ ask }))

    const onAnswered = vi.fn()

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout: vi.fn(), onAnswered }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))
    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(result.current.error).toBeNull()
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledWith(ask)
  })

  it('logs out instead of showing an error when the session is gone', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    const onLogout = vi.fn()

    const { result } = renderHook(() => useAnswerAsk({ token: TOKEN, onLogout, onAnswered: vi.fn() }))

    await act(() => result.current.answer(ASK_ID, { port: FLOW_YES_PORT }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
  })
})
