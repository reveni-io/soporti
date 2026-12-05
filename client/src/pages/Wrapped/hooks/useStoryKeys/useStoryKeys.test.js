import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useStoryKeys } from './useStoryKeys.js'

function setup() {
  const handlers = { onNext: vi.fn(), onPrev: vi.fn(), onTogglePause: vi.fn(), onClose: vi.fn() }
  const hook = renderHook(() => useStoryKeys(handlers))
  return { handlers, ...hook }
}

describe('useStoryKeys', () => {
  it('maps the arrows, space and escape to the story actions', async () => {
    const user = userEvent.setup()
    const { handlers } = setup()

    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowLeft}[Space]{Escape}')

    expect(handlers.onNext).toHaveBeenCalledTimes(2)
    expect(handlers.onPrev).toHaveBeenCalledTimes(1)
    expect(handlers.onTogglePause).toHaveBeenCalledTimes(1)
    expect(handlers.onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves space to a focused button so it is not pressed twice', async () => {
    const user = userEvent.setup()
    const { handlers } = setup()
    const button = document.createElement('button')
    document.body.append(button)
    button.focus()

    await user.keyboard('[Space]')

    expect(handlers.onTogglePause).not.toHaveBeenCalled()
    button.remove()
  })

  it('stops listening once unmounted', async () => {
    const user = userEvent.setup()
    const { handlers, unmount } = setup()

    unmount()
    await user.keyboard('{ArrowRight}')

    expect(handlers.onNext).not.toHaveBeenCalled()
  })
})
