import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useVoiceCatalogue } from './useVoiceCatalogue.js'

const CLARA = { id: 'voice-clara', name: 'Clara', description: '', language: 'en' }
const MATEO = { id: 'voice-mateo', name: 'Mateo', description: '', language: 'es' }

const OLD_VOICE = { id: 'voice-old', name: 'Old', description: '', language: 'en' }
const BUSY = 'Cartesia is already handling as many requests as its plan allows.'

function okResponse(body) {
  return { ok: true, status: 200, json: async () => body }
}

function failure(status, error) {
  return { ok: false, status, json: async () => ({ error }) }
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

  it('keeps the voices on screen when the next page fails, so it can be tried again', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))
      .mockResolvedValueOnce(failure(502, BUSY))
      .mockResolvedValueOnce(okResponse({ voices: [MATEO], nextCursor: null }))
    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia' }))
    await waitFor(() => expect(result.current.nextCursor).toBe('voice-clara'))

    await act(() => result.current.loadMore())

    expect(result.current.moreError).toBe(BUSY)
    expect(result.current.error).toBeNull()
    expect(result.current.voices).toEqual([CLARA])
    expect(result.current.nextCursor).toBe('voice-clara')

    await act(() => result.current.loadMore())

    expect(result.current.moreError).toBeNull()
    expect(result.current.voices).toEqual([CLARA, MATEO])
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls[2][0]).toBe('/api/admin/config/voice/voices?provider=cartesia&cursor=voice-clara')
  })

  it('drops a next page that arrives after the search changed', async () => {
    let finishOldPage
    global.fetch = vi.fn(url => {
      if (url.includes('cursor=')) return new Promise(done => (finishOldPage = done))
      if (url.includes('q=ma')) return Promise.resolve(okResponse({ voices: [MATEO], nextCursor: null }))
      return Promise.resolve(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))
    })
    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia' }))
    await waitFor(() => expect(result.current.nextCursor).toBe('voice-clara'))

    act(() => {
      result.current.loadMore()
    })
    act(() => result.current.setQuery('ma'))
    await waitFor(() => expect(result.current.voices).toEqual([MATEO]))
    await act(async () => finishOldPage(okResponse({ voices: [OLD_VOICE], nextCursor: 'voice-old' })))

    expect(result.current.voices).toEqual([MATEO])
    expect(result.current.nextCursor).toBeNull()
    expect(result.current.loadingMore).toBe(false)
    const [oldPageUrl, oldPageOptions] = global.fetch.mock.calls.find(([url]) => url.includes('cursor='))
    expect(oldPageUrl).toBe('/api/admin/config/voice/voices?provider=cartesia&cursor=voice-clara')
    expect(oldPageOptions.signal.aborted).toBe(true)
  })

  it('offers no next page while a new search has not answered yet', async () => {
    global.fetch = vi.fn(url => {
      if (url.includes('q=ma')) return new Promise(() => {})
      return Promise.resolve(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))
    })
    const { result } = renderHook(() => useVoiceCatalogue({ token: 'tok', provider: 'cartesia' }))
    await waitFor(() => expect(result.current.nextCursor).toBe('voice-clara'))

    act(() => result.current.setQuery('ma'))

    expect(result.current.nextCursor).toBeNull()
    expect(result.current.voices).toEqual([CLARA])
    act(() => result.current.setQuery(''))
    expect(result.current.nextCursor).toBe('voice-clara')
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
    expect(result.current.moreError).toBeNull()
    expect(result.current.loadingMore).toBe(false)
  })
})
