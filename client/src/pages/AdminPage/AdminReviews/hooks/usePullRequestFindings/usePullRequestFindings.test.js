import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePullRequestFindings } from './usePullRequestFindings.js'

const FINDINGS = [
  { id: 1, state: 'unanswered' },
  { id: 2, state: 'fixed' },
  { id: 3, state: 'declined' },
  { id: 4, state: 'closed_unanswered' },
]

describe('usePullRequestFindings', () => {
  it('counts each tab, with the threads closed without an answer under No answer, and counts as answered only fixed and declined', () => {
    const { result } = renderHook(() => usePullRequestFindings(FINDINGS))

    expect(result.current.tabs.map(({ value, label, count }) => ({ value, label, count }))).toEqual([
      { value: 'all', label: 'All', count: 4 },
      { value: 'unanswered', label: 'No answer', count: 2 },
      { value: 'fixed', label: 'Fixed', count: 1 },
      { value: 'declined', label: 'Declined', count: 1 },
    ])
    expect(result.current.byAnswer).toEqual({ fixed: 1, declined: 1, closed_unanswered: 1, unanswered: 1 })
    expect(result.current.title).toBe('2 of 4 findings answered')
    expect(result.current.tab).toBe('all')
    expect(result.current.shown.map(finding => finding.id)).toEqual([1, 2, 3, 4])
  })

  it('keeps only the findings of the tab picked', () => {
    const { result } = renderHook(() => usePullRequestFindings(FINDINGS))

    act(() => result.current.selectTab('unanswered'))

    expect(result.current.tab).toBe('unanswered')
    expect(result.current.shown.map(finding => finding.id)).toEqual([1, 4])
  })

  it('names a single finding in the singular', () => {
    const { result } = renderHook(() => usePullRequestFindings([{ id: 1, state: 'fixed' }]))

    expect(result.current.title).toBe('1 of 1 finding answered')
  })

  it('opens the first finding, and opens or closes any other', () => {
    const { result } = renderHook(() => usePullRequestFindings(FINDINGS))

    expect([...result.current.openIds]).toEqual([1])

    act(() => result.current.toggleFinding(3))

    expect([...result.current.openIds]).toEqual([1, 3])

    act(() => result.current.toggleFinding(1))

    expect([...result.current.openIds]).toEqual([3])
  })
})
