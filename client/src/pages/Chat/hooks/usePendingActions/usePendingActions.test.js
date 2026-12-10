import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePendingActions } from './usePendingActions.js'

describe('usePendingActions', () => {
  it('marks the action as pending while it runs and reloads when it succeeds', async () => {
    const onChanged = vi.fn()
    let finish
    const { result } = renderHook(() => usePendingActions({ onLogout: vi.fn(), onChanged }))

    let done
    act(() => {
      done = result.current.perform('save', () => new Promise(resolve => (finish = resolve)))
    })
    expect(result.current.pending).toBe('save')

    await act(async () => {
      finish()
      await done
    })

    expect(result.current.pending).toBeNull()
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('skips the reload when asked to', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() => usePendingActions({ onLogout: vi.fn(), onChanged }))

    await act(async () => {
      await result.current.perform('delete', async () => {}, { reload: false })
    })

    expect(onChanged).not.toHaveBeenCalled()
  })

  it('keeps the error, does not reload and returns false when the action fails', async () => {
    const onChanged = vi.fn()
    const { result } = renderHook(() => usePendingActions({ onLogout: vi.fn(), onChanged }))

    let isDone
    await act(async () => {
      isDone = await result.current.perform('save', async () => Promise.reject(new Error('Nope')))
    })

    expect(isDone).toBe(false)
    expect(result.current.error).toBe('Nope')
    expect(onChanged).not.toHaveBeenCalled()

    act(() => result.current.clearError())

    expect(result.current.error).toBeNull()
  })
})
