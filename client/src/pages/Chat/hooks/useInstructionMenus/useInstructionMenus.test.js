import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useInstructionMenus } from './useInstructionMenus.js'

const BOT = { id: 3, name: 'Ticket triager' }
const ODD_NAMED = { id: 4, name: 'Legal(/refunds', avatarSeed: 'legal' }
const SKILLS = [
  { id: 1, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' },
]
const DETACHED_TEXTAREA = { current: null }

function useInstruction(options) {
  const [value, setValue] = useState('')
  const menus = useInstructionMenus({
    ...options,
    field: { value, onChange: setValue, textareaRef: DETACHED_TEXTAREA },
  })

  return { value, setValue, menus }
}

function type(result, text) {
  act(() => {
    result.current.setValue(text)
    result.current.menus.track(text)
  })
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ skills: SKILLS }) })
})

describe('useInstructionMenus', () => {
  it('opens the skills of the bot of the routine on /', async () => {
    const { result } = renderHook(() =>
      useInstruction({ token: 'tok', onLogout: vi.fn(), bot: BOT, bots: [BOT, ODD_NAMED] })
    )

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/skills')

    type(result, 'Answer with /')

    expect(result.current.menus.isSkillMenuOpen).toBe(true)
    expect(result.current.menus.isMentionMenuOpen).toBe(false)
  })

  it('shows only the bots to mention when both menus match, and hands them the keys', async () => {
    const { result } = renderHook(() =>
      useInstruction({ token: 'tok', onLogout: vi.fn(), bot: BOT, bots: [BOT, ODD_NAMED] })
    )

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))

    type(result, '@Legal(/re')

    expect(result.current.menus.skillCommands.isOpen).toBe(true)
    expect(result.current.menus.isMentionMenuOpen).toBe(true)
    expect(result.current.menus.isSkillMenuOpen).toBe(false)

    act(() => {
      result.current.menus.onKeyDown({ key: 'Enter', preventDefault: vi.fn() })
    })

    expect(result.current.value).toBe('@Legal(/refunds ')
  })

  it('closes every menu when dismissed, which the editor does when the field loses focus', async () => {
    const { result } = renderHook(() =>
      useInstruction({ token: 'tok', onLogout: vi.fn(), bot: BOT, bots: [BOT, ODD_NAMED] })
    )

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))

    type(result, '/')

    act(() => {
      result.current.menus.dismiss()
    })

    expect(result.current.menus.isSkillMenuOpen).toBe(false)
    expect(result.current.menus.skillCommands.isOpen).toBe(false)
  })
})
