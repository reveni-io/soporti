import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useAdminNav } from './useAdminNav.js'

describe('useAdminNav', () => {
  it('has no results until something is typed, then matches labels and categories', () => {
    const { result } = renderHook(() => useAdminNav())

    expect(result.current.results).toBeNull()

    act(() => result.current.setQuery('monitoring'))
    expect(result.current.results.map(section => section.label)).toEqual(['Sentry', 'Better Stack'])

    act(() => result.current.setQuery('  USERS '))
    expect(result.current.results.map(section => section.label)).toEqual(['Users'])

    act(() => result.current.clearQuery())
    expect(result.current.query).toBe('')
    expect(result.current.results).toBeNull()
  })

  it('collapses and reopens a group', () => {
    const { result } = renderHook(() => useAdminNav())

    expect(result.current.isGroupOpen('assistant')).toBe(true)

    act(() => result.current.toggleGroup('assistant'))
    expect(result.current.isGroupOpen('assistant')).toBe(false)
    expect(result.current.isGroupOpen('workspace')).toBe(true)

    act(() => result.current.toggleGroup('assistant'))
    expect(result.current.isGroupOpen('assistant')).toBe(true)
  })

  it('focuses the search on cmd+k or ctrl+k and ignores a bare k', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const { result } = renderHook(() => useAdminNav())
    result.current.searchRef.current = input

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }))
    expect(document.activeElement).not.toBe(input)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
    expect(document.activeElement).toBe(input)

    input.blur()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', ctrlKey: true }))
    expect(document.activeElement).toBe(input)

    input.remove()
  })
})
