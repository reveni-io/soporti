import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBotSkillCommands } from './useBotSkillCommands.js'

const REFUND = { id: 1, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' }
const TRIAGE = { id: 2, name: 'ticket-triage', whenToUse: 'Triage a ticket.', updatedAt: '2026-12-31T10:00:00Z' }

function skillsResponse(skills) {
  return { ok: true, status: 200, json: async () => ({ skills }) }
}

describe('useBotSkillCommands', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('loads the skills of the bot of the chat', async () => {
    global.fetch = vi.fn().mockResolvedValue(skillsResponse([REFUND]))

    const { result } = renderHook(() =>
      useBotSkillCommands('token', { botId: 4, isAnswering: false, onLogout: vi.fn() })
    )

    await waitFor(() => expect(result.current.skills).toEqual([REFUND]))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/4/skills')
  })

  it('loads nothing outside the chat of a bot', () => {
    global.fetch = vi.fn()

    const { result } = renderHook(() =>
      useBotSkillCommands('token', { botId: null, isAnswering: false, onLogout: vi.fn() })
    )

    expect(result.current.skills).toEqual([])
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('loads the skills again when the bot finishes answering, since it may have saved, changed or forgotten one', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(skillsResponse([REFUND]))
      .mockResolvedValueOnce(skillsResponse([TRIAGE]))
    const { result, rerender } = renderHook(
      ({ isAnswering }) => useBotSkillCommands('token', { botId: 4, isAnswering, onLogout: vi.fn() }),
      { initialProps: { isAnswering: false } }
    )
    await waitFor(() => expect(result.current.skills).toEqual([REFUND]))

    rerender({ isAnswering: true })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    rerender({ isAnswering: false })

    await waitFor(() => expect(result.current.skills).toEqual([TRIAGE]))
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('never offers the skills of the bot opened before', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(skillsResponse([REFUND]))
      .mockReturnValueOnce(new Promise(() => {}))
    const { result, rerender } = renderHook(
      ({ botId }) => useBotSkillCommands('token', { botId, isAnswering: false, onLogout: vi.fn() }),
      { initialProps: { botId: 4 } }
    )
    await waitFor(() => expect(result.current.skills).toEqual([REFUND]))

    rerender({ botId: 5 })
    expect(result.current.skills).toEqual([])

    rerender({ botId: null })
    expect(result.current.skills).toEqual([])
  })

  it('keeps the skills of the bot now open when a reload of the bot before comes back late', async () => {
    let answerLate
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(skillsResponse([REFUND]))
      .mockReturnValueOnce(
        new Promise(resolve => {
          answerLate = resolve
        })
      )
      .mockResolvedValueOnce(skillsResponse([TRIAGE]))
    const { result, rerender } = renderHook(
      ({ botId, isAnswering }) => useBotSkillCommands('token', { botId, isAnswering, onLogout: vi.fn() }),
      { initialProps: { botId: 4, isAnswering: false } }
    )
    await waitFor(() => expect(result.current.skills).toEqual([REFUND]))
    rerender({ botId: 4, isAnswering: true })
    rerender({ botId: 4, isAnswering: false })
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))

    rerender({ botId: 5, isAnswering: false })
    await waitFor(() => expect(result.current.skills).toEqual([TRIAGE]))
    await act(async () => {
      answerLate(skillsResponse([REFUND]))
    })

    expect(result.current.skills).toEqual([TRIAGE])
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/bots/4/skills',
      '/api/bots/4/skills',
      '/api/bots/5/skills',
    ])
  })

  it('logs the user out when the session expired', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    renderHook(() => useBotSkillCommands('token', { botId: 4, isAnswering: false, onLogout }))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })
})
