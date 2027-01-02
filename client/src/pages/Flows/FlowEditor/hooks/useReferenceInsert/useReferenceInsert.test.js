import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useReferenceInsert } from './useReferenceInsert.js'

const REPLY = '@draft.reply'
const REPLY_ABOUT = 'what “Write the reply” gives back as reply'

describe('useReferenceInsert', () => {
  it('names each known field the text uses once, and leaves out the ones no block gives', () => {
    const about = { [REPLY]: REPLY_ABOUT }

    const { result } = renderHook(() => {
      return useReferenceInsert({
        value: `${REPLY} and ${REPLY}, not @gone.field`,
        about,
        onChange: vi.fn(),
      })
    })

    expect(result.current.used).toEqual([REPLY])
  })

  it('adds a field after the text with a space only when one is missing', async () => {
    const about = { [REPLY]: REPLY_ABOUT }
    const onChange = vi.fn()

    const { result, rerender } = renderHook(({ value }) => useReferenceInsert({ value, about, onChange }), {
      initialProps: { value: undefined },
    })

    await act(() => result.current.handleInsert(REPLY))

    rerender({ value: 'Check' })

    await act(() => result.current.handleInsert(REPLY))

    rerender({ value: 'Check ' })

    await act(() => result.current.handleInsert(REPLY))

    expect(result.current.text).toBe('Check ')
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange.mock.calls).toEqual([[REPLY], [`Check ${REPLY}`], [`Check ${REPLY}`]])
  })
})
