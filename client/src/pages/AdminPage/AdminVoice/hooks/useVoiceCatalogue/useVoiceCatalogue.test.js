import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useVoiceCatalogue } from './useVoiceCatalogue.js'

const CLARA = { id: 'voice-clara', name: 'Clara', description: '', language: 'en' }
const MATEO = { id: 'voice-mateo', name: 'Mateo', description: '', language: 'es' }

function okResponse(body) {
  return { ok: true, status: 200, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useVoiceCatalogue', () => {
  it('lists the first page of a provider straight away', async () => {
    global.fetch = vi.fn().mockResolvedValue(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))

    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia' }))

    await waitFor(() => expect(result.current.voices).toEqual([CLARA]))
    expect(result.current.loading).toBe(false)
    expect(result.current.nextCursor).toBe('voice-clara')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/admin/config/voice/voices?provider=cartesia')
  })

  it('waits for the typing to stop and keeps only the latest search', async () => {
    global.fetch = vi.fn(async url => {
      return okResponse({ voices: url.includes('q=ma') ? [MATEO] : [CLARA], nextCursor: null })
    })
    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia' }))
    await waitFor(() => expect(result.current.voices).toEqual([CLARA]))

    act(() => result.current.setQuery('m'))
    act(() => result.current.setQuery('ma'))

    await waitFor(() => expect(result.current.voices).toEqual([MATEO]))
    const searches = global.fetch.mock.calls.map(([url]) => url).filter(url => url.includes('q='))
    expect(searches).toEqual(['/api/admin/config/voice/voices?provider=cartesia&q=ma'])
  })

  it('logs out when the session expired while loading more', async () => {
    const onLogout = vi.fn()
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })
    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia', onLogout }))
    await waitFor(() => expect(result.current.nextCursor).toBe('voice-clara'))

    await act(() => result.current.loadMore())

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
    expect(result.current.loadingMore).toBe(false)
  })
})
