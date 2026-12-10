import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSaveShortcut } from './useSaveShortcut.js'

function press(init) {
  const event = new KeyboardEvent('keydown', { cancelable: true, ...init })
  window.dispatchEvent(event)
  return event
}

describe('useSaveShortcut', () => {
  it('saves on Cmd+S and Ctrl+S and keeps the browser from saving the page', () => {
    const save = vi.fn()
    renderHook(() => useSaveShortcut(save))

    const withMeta = press({ key: 's', metaKey: true })
    const withCtrl = press({ key: 'S', ctrlKey: true })

    expect(save).toHaveBeenCalledTimes(2)
    expect(withMeta.defaultPrevented).toBe(true)
    expect(withCtrl.defaultPrevented).toBe(true)
  })

  it('ignores a plain s and other shortcuts', () => {
    const save = vi.fn()
    renderHook(() => useSaveShortcut(save))

    press({ key: 's' })
    press({ key: 'a', metaKey: true })

    expect(save).not.toHaveBeenCalled()
  })

  it('calls the latest save and stops listening when unmounted', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender, unmount } = renderHook(({ save }) => useSaveShortcut(save), { initialProps: { save: first } })

    rerender({ save: second })
    press({ key: 's', ctrlKey: true })
    unmount()
    press({ key: 's', ctrlKey: true })

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
