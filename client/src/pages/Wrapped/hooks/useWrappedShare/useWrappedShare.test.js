import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useWrappedShare } from './useWrappedShare.js'

afterEach(() => {
  delete navigator.share
})

describe('useWrappedShare', () => {
  it('opens the native share sheet with the wrapped link when the browser has one', async () => {
    navigator.share = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useWrappedShare())

    await act(() => result.current.share())

    expect(navigator.share).toHaveBeenCalledTimes(1)
    expect(navigator.share).toHaveBeenCalledWith({
      title: 'Soporti Wrapped',
      text: 'The year in Soporti, in numbers. Play yours:',
      url: `${window.location.origin}/wrapped`,
    })
    expect(result.current.isCopied).toBe(false)
  })

  it('ignores a share sheet the user dismissed', async () => {
    navigator.share = vi.fn().mockRejectedValue(new DOMException('Share canceled', 'AbortError'))
    const { result } = renderHook(() => useWrappedShare())

    await act(() => result.current.share())

    expect(result.current.isCopied).toBe(false)
  })

  it('copies the link and says so when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { result } = renderHook(() => useWrappedShare())

    await act(() => result.current.share())

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/wrapped`)
    expect(result.current.isCopied).toBe(true)
  })
})
