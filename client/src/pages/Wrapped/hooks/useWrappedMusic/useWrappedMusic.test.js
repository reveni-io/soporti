import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const music = { start: vi.fn(), stop: vi.fn(), setMuted: vi.fn() }
const createWrappedMusic = vi.fn(() => music)

vi.mock('../../wrapped-music.js', () => ({ createWrappedMusic }))

const { useWrappedMusic } = await import('./useWrappedMusic.js')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useWrappedMusic', () => {
  it('creates the music only when it is started', () => {
    const { result } = renderHook(() => useWrappedMusic())
    expect(createWrappedMusic).not.toHaveBeenCalled()

    act(() => result.current.start())

    expect(createWrappedMusic).toHaveBeenCalledTimes(1)
    expect(music.setMuted).toHaveBeenCalledWith(false)
    expect(music.start).toHaveBeenCalledTimes(1)
  })

  it('mutes and unmutes the music that is playing', () => {
    const { result } = renderHook(() => useWrappedMusic())
    act(() => result.current.start())

    act(() => result.current.toggleMuted())
    expect(result.current.isMuted).toBe(true)
    expect(music.setMuted).toHaveBeenLastCalledWith(true)

    act(() => result.current.toggleMuted())
    expect(result.current.isMuted).toBe(false)
    expect(music.setMuted).toHaveBeenLastCalledWith(false)
  })

  it('keeps the mute choice made before the music starts', () => {
    const { result } = renderHook(() => useWrappedMusic())

    act(() => result.current.toggleMuted())
    act(() => result.current.start())

    expect(music.setMuted).toHaveBeenCalledTimes(1)
    expect(music.setMuted).toHaveBeenCalledWith(true)
  })

  it('stops the music when the player goes away', () => {
    const { result, unmount } = renderHook(() => useWrappedMusic())
    act(() => result.current.start())

    unmount()

    expect(music.stop).toHaveBeenCalledTimes(1)
  })
})
