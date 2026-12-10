import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRoutineDraft } from './useRoutineDraft.js'

const ROUTINE = {
  title: 'Queue review',
  instruction: 'Review the tickets.',
  frequency: 'daily',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
}

describe('useRoutineDraft', () => {
  it('starts from the routine', () => {
    const { result } = renderHook(() => useRoutineDraft(ROUTINE))

    expect(result.current.draft).toMatchObject({ title: 'Queue review', hour: 17, frequency: 'daily' })
    expect(result.current.problem).toBeNull()
  })

  it('merges a patch and reports the problem that follows', () => {
    const { result } = renderHook(() => useRoutineDraft(ROUTINE))

    act(() => result.current.update({ title: '' }))

    expect(result.current.draft.title).toBe('')
    expect(result.current.draft.instruction).toBe('Review the tickets.')
    expect(result.current.problem).toBe('Give the routine a title.')
  })
})
