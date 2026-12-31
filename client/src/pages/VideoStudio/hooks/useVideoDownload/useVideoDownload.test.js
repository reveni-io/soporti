import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useVideoDownload } from './useVideoDownload.js'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'

let saved

beforeEach(() => {
  vi.restoreAllMocks()
  saved = []
  URL.createObjectURL = vi.fn(() => 'blob:video')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordClick() {
    saved.push({ href: this.getAttribute('href'), download: this.download, attached: document.body.contains(this) })
  })
})

describe('useVideoDownload', () => {
  it('fetches the MP4 with the token only when asked and saves it under the given name', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['mp4']) })

    const { result } = renderHook(() => useVideoDownload({ token: 'tok', videoId: VIDEO_ID, onLogout: vi.fn() }))

    expect(global.fetch).not.toHaveBeenCalled()
    await act(() => result.current.download(2, 'refunds-v2.mp4'))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO_ID}/versions/2/video`)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(saved).toEqual([{ href: 'blob:video', download: 'refunds-v2.mp4', attached: true }])
    expect(document.querySelector('a[download]')).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:video')
    expect(result.current.downloading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('downloads another file of the version with the loader it is given', async () => {
    const load = vi.fn().mockResolvedValue(new Blob(['1']))

    const { result } = renderHook(() => useVideoDownload({ token: 'tok', videoId: VIDEO_ID, onLogout: vi.fn(), load }))

    await act(() => result.current.download(3, 'refunds-v3.srt'))

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('tok', VIDEO_ID, 3)
    expect(saved).toEqual([{ href: 'blob:video', download: 'refunds-v3.srt', attached: true }])
  })

  it('says why the MP4 could not be fetched', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Disk gone.' }) })

    const { result } = renderHook(() => useVideoDownload({ token: 'tok', videoId: VIDEO_ID, onLogout: vi.fn() }))

    await act(() => result.current.download(1, 'refunds-v1.mp4'))

    expect(result.current.error).toBe('Disk gone.')
    expect(saved).toEqual([])
  })

  it('logs out on a 401 instead of showing an error', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Expired.' }) })

    const onLogout = vi.fn()
    const { result } = renderHook(() => useVideoDownload({ token: 'tok', videoId: VIDEO_ID, onLogout }))

    await act(() => result.current.download(1, 'refunds-v1.mp4'))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })
})
