import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBotSkillEditor } from './useBotSkillEditor.js'

const SKILL = {
  id: 2,
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  instructions: '1. Search the disputes.\n2. Answer with a table.',
  updatedAt: '2026-12-30T10:00:00.000Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useBotSkillEditor', () => {
  it('loads the skill with its whole instructions when it opens', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ skill: SKILL }))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved: vi.fn() })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/skills/disputes-summary')
    expect(result.current.draft).toEqual({
      name: 'disputes-summary',
      whenToUse: 'When asked for the weekly disputes summary.',
      instructions: '1. Search the disputes.\n2. Answer with a table.',
    })
    expect(result.current.canSave).toBe(false)
  })

  it('saves the changed skill under its current name and tells the page', async () => {
    const onSaved = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skill: SKILL }))
      .mockResolvedValue(respond({ skill: { ...SKILL, name: 'disputes-report' } }))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.update('name', 'disputes-report'))
    expect(result.current.canSave).toBe(true)
    await act(async () => {
      await result.current.save()
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[1][0]).toBe('/api/bots/3/skills/disputes-summary')
    expect(global.fetch.mock.calls[1][1].method).toBe('PUT')
    expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({
      name: 'disputes-report',
      whenToUse: SKILL.whenToUse,
      instructions: SKILL.instructions,
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('cannot save a name the bot could not use, or an empty field', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ skill: SKILL }))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved: vi.fn() })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.update('name', 'disputes summary'))
    expect(result.current.isNameInvalid).toBe(true)
    expect(result.current.canSave).toBe(false)

    act(() => result.current.update('name', 'disputes-report'))
    act(() => result.current.update('whenToUse', '   '))
    expect(result.current.isNameInvalid).toBe(false)
    expect(result.current.canSave).toBe(false)
  })

  it('says the bot deleted or renamed the skill meanwhile and keeps what was written', async () => {
    const onSaved = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skill: SKILL }))
      .mockResolvedValue(respond({ error: 'Skill not found.' }, 404))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.update('instructions', 'Answer with a list.'))
    await act(async () => {
      await result.current.save()
    })

    expect(result.current.saveError).toBe(
      'This skill is no longer there: the bot deleted or renamed it while you were editing. What you wrote is still here.'
    )
    expect(result.current.draft.instructions).toBe('Answer with a list.')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('shows the reason the server refused the skill, such as a name another skill uses', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skill: SKILL }))
      .mockResolvedValue(respond({ error: 'This bot already has a skill named "urgent-tickets".' }, 409))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved: vi.fn() })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.update('name', 'urgent-tickets'))
    await act(async () => {
      await result.current.save()
    })

    expect(result.current.saveError).toBe('This bot already has a skill named "urgent-tickets".')
    expect(result.current.draft.name).toBe('urgent-tickets')
  })

  it('shows why the skill could not be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Skill not found.' }, 404))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout: vi.fn(), onSaved: vi.fn() })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.loadError).toBe('Skill not found.')
    expect(result.current.draft).toBeNull()
  })

  it('logs out when loading the skill answers 401', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))

    renderHook(() => useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout, onSaved: vi.fn() }))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('logs out when saving answers 401', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ skill: SKILL }))
      .mockResolvedValue(respond({}, 401))
    const { result } = renderHook(() =>
      useBotSkillEditor('tok', { botId: 3, skillName: 'disputes-summary', onLogout, onSaved: vi.fn() })
    )
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => result.current.update('whenToUse', 'Every Monday.'))
    await act(async () => {
      await result.current.save()
    })

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.saveError).toBeNull()
  })
})
