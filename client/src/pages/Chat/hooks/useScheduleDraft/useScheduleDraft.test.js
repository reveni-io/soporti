import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleDrafts } from '../useScheduleDrafts/useScheduleDrafts.js'
import { useScheduleDraft } from './useScheduleDraft.js'

const SAVED = {
  title: '',
  question: 'Failed payments',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  weekday: 1,
  monthDay: 1,
  timezone: 'UTC',
}

function useDraftWithStore() {
  const drafts = useScheduleDrafts()
  return { drafts, draft: useScheduleDraft(drafts, 3, SAVED) }
}

describe('useScheduleDraft', () => {
  it('shows the saved version until something changes', () => {
    const { result } = renderHook(() => useDraftWithStore())

    expect(result.current.draft.draft).toBe(SAVED)
    expect(result.current.draft.isDirty).toBe(false)
  })

  it('stores a change as an unsaved draft', () => {
    const { result } = renderHook(() => useDraftWithStore())

    act(() => result.current.draft.update({ minute: 30 }))

    expect(result.current.draft.isDirty).toBe(true)
    expect(result.current.draft.draft.minute).toBe(30)
    expect(result.current.drafts.drafts[3].minute).toBe(30)
  })

  it('forgets the draft when the change is undone by hand or discarded', () => {
    const { result } = renderHook(() => useDraftWithStore())

    act(() => result.current.draft.update({ minute: 30 }))
    act(() => result.current.draft.update({ minute: 0 }))
    expect(result.current.draft.isDirty).toBe(false)

    act(() => result.current.draft.update({ question: 'Open PRs' }))
    act(() => result.current.draft.discard())
    expect(result.current.draft.isDirty).toBe(false)
    expect(result.current.draft.draft.question).toBe('Failed payments')
  })

  it('uses the comparison it is given to decide what counts as a change', () => {
    function useCustom() {
      const drafts = useScheduleDrafts()
      return { drafts, draft: useScheduleDraft(drafts, 3, SAVED, (next, saved) => next.minute !== saved.minute) }
    }
    const { result } = renderHook(() => useCustom())

    act(() => result.current.draft.update({ question: 'Open PRs' }))
    expect(result.current.draft.isDirty).toBe(false)

    act(() => result.current.draft.update({ minute: 5 }))
    expect(result.current.draft.isDirty).toBe(true)
  })
})
