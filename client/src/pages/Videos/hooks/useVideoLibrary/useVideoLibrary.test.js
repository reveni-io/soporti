import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useVideoLibrary } from './useVideoLibrary.js'

const MONTHLY_REPORT = {
  id: 'a',
  title: 'Monthly report',
  status: 'ready',
  format: '16:9',
  repos: ['acme/reports'],
  parentVideoId: null,
  previewVersion: 1,
}

describe('useVideoLibrary', () => {
  it('returns the groups of the videos that match the search', () => {
    const { result } = renderHook(() => useVideoLibrary([MONTHLY_REPORT], 'report'))

    expect(result.current.hasMatches).toBe(true)
    expect(result.current.groups).toEqual([
      { id: 'ready', title: 'Ready to watch', items: [{ video: MONTHLY_REPORT, alsoFormats: [] }] },
    ])
  })

  it('says when no video matches the search', () => {
    const { result } = renderHook(() => useVideoLibrary([MONTHLY_REPORT], 'invoices'))

    expect(result.current).toEqual({ groups: [], hasMatches: false })
  })
})
