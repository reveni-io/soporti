import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useOpenedFinding } from './useOpenedFinding.js'

const FINDINGS = [{ id: 7 }, { id: 9 }]

function wrapperAt(entry) {
  return function Wrapper({ children }) {
    return createElement(MemoryRouter, { initialEntries: [entry] }, children)
  }
}

function useOpenedFindingWithLocation(findings) {
  return { ...useOpenedFinding(findings), location: useLocation() }
}

describe('useOpenedFinding', () => {
  it('opens a finding at its own address, and going back returns to the pull request and its row', () => {
    const { result } = renderHook(() => useOpenedFindingWithLocation(FINDINGS), {
      wrapper: wrapperAt('/admin/reviews/acme/shop/1284'),
    })

    expect(result.current.opened).toBeNull()

    act(() => result.current.openFinding(9))

    expect(result.current.location.search).toBe('?finding=9')
    expect(result.current.opened).toEqual({ finding: FINDINGS[1], position: 2 })
    expect(result.current.returnId).toBeNull()

    act(() => result.current.closeFinding())

    expect(result.current.location.search).toBe('')
    expect(result.current.opened).toBeNull()
    expect(result.current.returnId).toBe(9)

    act(() => result.current.forgetReturn())

    expect(result.current.returnId).toBeNull()
  })

  it('goes back to the pull request from a finding opened by its link, without leaving the page', () => {
    const { result } = renderHook(() => useOpenedFindingWithLocation(FINDINGS), {
      wrapper: wrapperAt('/admin/reviews/acme/shop/1284?finding=7'),
    })

    expect(result.current.opened).toEqual({ finding: FINDINGS[0], position: 1 })

    act(() => result.current.closeFinding())

    expect(result.current.location.pathname).toBe('/admin/reviews/acme/shop/1284')
    expect(result.current.location.search).toBe('')
    expect(result.current.returnId).toBe(7)
  })

  it('opens nothing for a finding that is not on the pull request', () => {
    const { result } = renderHook(() => useOpenedFindingWithLocation(FINDINGS), {
      wrapper: wrapperAt('/admin/reviews/acme/shop/1284?finding=abc'),
    })

    expect(result.current.opened).toBeNull()
  })
})
