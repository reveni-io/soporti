import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBotSkills } from './useBotSkills.js'

const SKILL = {
  id: 2,
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  updatedAt: '2026-12-30T10:00:00.000Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useBotSkills', () => {
  it('loads the skills of the bot', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ skills: [SKILL] }))

    const { result } = renderHook(() => useBotSkills('tok', 3, vi.fn()))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.skills).toEqual([SKILL])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/skills')
  })

  it('deletes a skill by its name and reloads the list', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skills: [SKILL] }))
      .mockResolvedValueOnce(respond({ ok: true }))
      .mockResolvedValue(respond({ skills: [] }))

    const { result } = renderHook(() => useBotSkills('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.remove('disputes-summary')
    })

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/3/skills/disputes-summary')
    expect(global.fetch.mock.calls[1][1].method).toBe('DELETE')
    expect(result.current.skills).toEqual([])
  })

  it('keeps the list and exposes the error when a skill cannot be deleted', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skills: [SKILL] }))
      .mockResolvedValue(respond({}, 500))

    const { result } = renderHook(() => useBotSkills('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.remove('disputes-summary')
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(result.current.actionError).toBe('Failed to delete the skill')
    expect(result.current.skills).toEqual([SKILL])
  })

  it('logs out when deleting answers 401', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skills: [SKILL] }))
      .mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()

    const { result } = renderHook(() => useBotSkills('tok', 3, onLogout))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.remove('disputes-summary')
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.actionError).toBeNull()
  })

  it('loads the list again on demand', async () => {
    const saved = { ...SKILL, id: 3, name: 'refund-reply' }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skills: [SKILL] }))
      .mockResolvedValue(respond({ skills: [SKILL, saved] }))

    const { result } = renderHook(() => useBotSkills('tok', 3, vi.fn()))
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.reload()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/3/skills')
    expect(result.current.skills).toEqual([SKILL, saved])
  })

  it('shows none of the skills of the bot opened before and says it is loading while the skills of the new one load', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skills: [SKILL] }))
      .mockReturnValue(new Promise(() => {}))

    const { result, rerender } = renderHook(({ botId }) => useBotSkills('tok', botId, vi.fn()), {
      initialProps: { botId: 3 },
    })
    await waitFor(() => expect(result.current.skills).toEqual([SKILL]))

    rerender({ botId: 4 })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/4/skills')
    expect(result.current.skills).toEqual([])
    expect(result.current.loading).toBe(true)
  })
})
