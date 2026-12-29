import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { traitsOf } from 'botijo'
import { useBotForm } from './useBotForm.js'

const TRIAGER = {
  id: 3,
  name: 'Ticket triager',
  description: 'Tickets',
  profile: 'tech',
  avatarSeed: 'seed-3',
  avatarStyle: { shape: 'cloud', color: 'teal', eyes: 'dot', finish: 'pearl', mood: 'confused' },
}

function lookOf(seed) {
  const { shape, color, eyes } = traitsOf(seed)

  return { shape, color, eyes }
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useBotForm', () => {
  it('starts a new bot empty, with the support profile and a random avatar', () => {
    const { result } = renderHook(() => useBotForm({ bot: null, token: 'tok' }))

    expect(result.current.isEditing).toBe(false)
    expect(result.current.name).toBe('')
    expect(result.current.profile).toBe('support')
    expect(result.current.avatarSeed).toMatch(/^[0-9a-f]{32}$/)
    expect(result.current.canSave).toBe(false)
  })

  it('gives a new bot the look of its random seed, glossy and in a neutral mood', () => {
    const { result } = renderHook(() => useBotForm({ bot: null, token: 'tok' }))

    const { avatarSeed, avatarStyle } = result.current
    expect(avatarStyle).toEqual({ ...lookOf(avatarSeed), finish: 'gloss', mood: 'idle' })
  })

  it('starts a bot whose avatar was never styled from the look of its seed', () => {
    const { result } = renderHook(() => useBotForm({ bot: { ...TRIAGER, avatarStyle: null }, token: 'tok' }))

    expect(result.current.avatarStyle).toEqual({ ...lookOf('seed-3'), finish: 'gloss', mood: 'idle' })
  })

  it('starts from the bot it edits', () => {
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok' }))

    expect(result.current.isEditing).toBe(true)
    expect(result.current.name).toBe('Ticket triager')
    expect(result.current.profile).toBe('tech')
    expect(result.current.avatarSeed).toBe('seed-3')
    expect(result.current.avatarStyle).toEqual(TRIAGER.avatarStyle)
    expect(result.current.canSave).toBe(true)
  })

  it('takes the look of a new seed on shuffle and keeps the finish and the mood', () => {
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok' }))

    act(() => result.current.shuffleAvatar())

    expect(result.current.avatarSeed).toMatch(/^[0-9a-f]{32}$/)
    expect(result.current.avatarStyle).toEqual({
      ...lookOf(result.current.avatarSeed),
      finish: 'pearl',
      mood: 'confused',
    })
  })

  it('pins one trait at a time and keeps the others', () => {
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok' }))

    act(() => result.current.pickAvatarTrait('shape', 'flower'))
    act(() => result.current.pickAvatarTrait('color', 'rose'))

    expect(result.current.avatarStyle).toEqual({ ...TRIAGER.avatarStyle, shape: 'flower', color: 'rose' })
    expect(result.current.avatarSeed).toBe('seed-3')
  })

  it('does not submit an incomplete bot', async () => {
    global.fetch = vi.fn()
    const onCreated = vi.fn()
    const { result } = renderHook(() => useBotForm({ bot: null, token: 'tok', onCreated }))

    act(() => result.current.setName('Triager'))
    await act(async () => {
      await result.current.submit()
    })

    expect(global.fetch).not.toHaveBeenCalled()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('hands the updated bot back after saving', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: { ...TRIAGER, profile: 'support' } }))
    const onUpdated = vi.fn()
    const onCreated = vi.fn()
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok', onUpdated, onCreated }))

    act(() => result.current.setProfile('support'))
    await act(async () => {
      await result.current.submit()
    })

    expect(onUpdated).toHaveBeenCalledTimes(1)
    expect(onUpdated).toHaveBeenCalledWith({ ...TRIAGER, profile: 'support' })
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('exposes the save error', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Invalid name.' }, 400))
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok', onUpdated: vi.fn() }))

    await act(async () => {
      await result.current.submit()
    })

    expect(result.current.saveError).toBe('Invalid name.')
    expect(result.current.isSaving).toBe(false)
  })

  it('hands the deleted bot back', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ ok: true }))
    const onDeleted = vi.fn()
    const { result } = renderHook(() => useBotForm({ bot: TRIAGER, token: 'tok', onDeleted }))

    await act(async () => {
      await result.current.remove()
    })

    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith(TRIAGER)
    expect(result.current.deleteError).toBeNull()
  })
})
