import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { renderHook, act } from '@testing-library/react'
import { useSkillCompletion } from './useSkillCompletion.js'

const TRIAGE = { id: 1, name: 'ticket-triage', whenToUse: 'Sort the new tickets.', updatedAt: '2026-12-31T10:00:00Z' }
const REFUND = { id: 2, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' }
const SKILLS = [TRIAGE, REFUND]
const DETACHED_TEXTAREA = { current: null }

function useInstruction(skills = SKILLS) {
  const [value, setValue] = useState('')
  const commands = useSkillCompletion({ skills, value, onChange: setValue, textareaRef: DETACHED_TEXTAREA })

  return { value, setValue, commands }
}

function type(result, text) {
  act(() => {
    result.current.setValue(text)
    result.current.commands.track(text)
  })
}

function optionNames(result) {
  return result.current.commands.candidates.map(skill => skill.name)
}

describe('useSkillCompletion', () => {
  it.each([['/'], ['Triage the new tickets with /'], ['Triage them (/'], ['Use "/']])(
    'lists the skills of the bot after %s',
    text => {
      const { result } = renderHook(() => useInstruction())

      type(result, text)

      expect(result.current.commands.isOpen).toBe(true)
      expect(optionNames(result)).toEqual(['ticket-triage', 'refund-reply'])
    }
  )

  it.each([['Check https:/'], ['Check https://'], ['y/'], ['Call /api/']])('offers nothing after %s', text => {
    const { result } = renderHook(() => useInstruction())

    type(result, text)

    expect(result.current.commands.isOpen).toBe(false)
  })

  it('filters by the start of the name and shows each skill with what it is for, under no title', () => {
    const { result } = renderHook(() => useInstruction())

    type(result, 'Answer with /ref')

    const [group, ...others] = result.current.commands.groups
    expect(others).toEqual([])
    expect(group.title).toBeNull()
    expect(group.skills.map(skill => [skill.name, skill.description])).toEqual([
      ['refund-reply', 'Answer a refund request.'],
    ])
  })

  it('writes the picked skill as a slash and its name', () => {
    const { result } = renderHook(() => useInstruction())

    type(result, 'Triage with /t')

    act(() => {
      result.current.commands.onKeyDown({ key: 'Enter', preventDefault: vi.fn() })
    })

    expect(result.current.value).toBe('Triage with /ticket-triage ')
    expect(result.current.commands.isOpen).toBe(false)
  })

  it('never opens when the bot has no skills', () => {
    const { result } = renderHook(() => useInstruction([]))

    type(result, '/')

    expect(result.current.commands.isOpen).toBe(false)
  })
})
