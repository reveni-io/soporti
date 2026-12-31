import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useInstantCapture } from './useInstantCapture.js'

const SCENES = [
  { id: 'hook', start: 0, end: 22.1, title: 'Hook' },
  { id: 'send', start: 22.1, end: 30, title: 'Send' },
]

describe('useInstantCapture', () => {
  it('shows the second the preview reports and captures the one it stops on, with the scene of that second', async () => {
    const player = { time: 22.04, pause: vi.fn().mockResolvedValue(22.13) }
    const onCapture = vi.fn()
    const { result } = renderHook(() => useInstantCapture({ player, scenes: SCENES, version: 2, onCapture }))

    expect(result.current.second).toBe(22)

    await act(() => result.current.capture())

    expect(player.pause).toHaveBeenCalledTimes(1)
    expect(onCapture).toHaveBeenCalledTimes(1)
    expect(onCapture).toHaveBeenCalledWith({ version: 2, second: 22.1, scene: { id: 'send', title: 'Send' } })
  })

  it('captures an instant with no scene when the version has none', async () => {
    const player = { time: 4, pause: vi.fn().mockResolvedValue(4) }
    const onCapture = vi.fn()
    const { result } = renderHook(() => useInstantCapture({ player, scenes: [], version: 1, onCapture }))

    await act(() => result.current.capture())

    expect(onCapture).toHaveBeenCalledTimes(1)
    expect(onCapture).toHaveBeenCalledWith({ version: 1, second: 4, scene: null })
  })
})
