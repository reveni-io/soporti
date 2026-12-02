import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useScheduleDrafts } from './useScheduleDrafts.js'

function fireBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event
}

describe('useScheduleDrafts', () => {
  it('keeps one draft per key until it is cleared', () => {
    const { result } = renderHook(() => useScheduleDrafts())

    act(() => result.current.setDraft(3, { question: 'A' }))
    act(() => result.current.setDraft('new', { question: 'B' }))
    expect(result.current.drafts).toEqual({ 3: { question: 'A' }, new: { question: 'B' } })

    act(() => result.current.clearDraft(3))
    expect(result.current.drafts).toEqual({ new: { question: 'B' } })
  })

  it('asks the browser to confirm leaving only while a draft is unsaved', () => {
    const { result, unmount } = renderHook(() => useScheduleDrafts())

    expect(fireBeforeUnload().defaultPrevented).toBe(false)

    act(() => result.current.setDraft(3, { question: 'A' }))
    expect(fireBeforeUnload().defaultPrevented).toBe(true)

    act(() => result.current.clearDraft(3))
    expect(fireBeforeUnload().defaultPrevented).toBe(false)
    unmount()
  })

  it('stops listening once unmounted', () => {
    const { result, unmount } = renderHook(() => useScheduleDrafts())
    act(() => result.current.setDraft(3, { question: 'A' }))

    unmount()

    expect(fireBeforeUnload().defaultPrevented).toBe(false)
  })
})
