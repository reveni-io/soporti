import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useVideoLibrary } from './useVideoLibrary.js'

describe('useVideoLibrary', () => {
  it('returns the groups of the videos that match the search', () => {
    const video = {
      id: 'a',
      title: 'Monthly report',
      status: 'ready',
      format: '16:9',
      repos: ['acme/reports'],
      parentVideoId: null,
      previewVersion: 1,
    }

    const { result } = renderHook(() => useVideoLibrary([video], 'report'))

    expect(result.current.hasMatches).toBe(true)
    expect(result.current.groups).toEqual([
      { id: 'ready', title: 'Ready to watch', items: [{ video, alsoFormats: [] }] },
    ])
  })

  it('says when no video matches the search', () => {
    const video = {
      id: 'a',
      title: 'Monthly report',
      status: 'ready',
      format: '16:9',
      repos: ['acme/reports'],
      parentVideoId: null,
      previewVersion: 1,
    }

    const { result } = renderHook(() => useVideoLibrary([video], 'invoices'))

    expect(result.current).toEqual({ groups: [], hasMatches: false })
  })
})
