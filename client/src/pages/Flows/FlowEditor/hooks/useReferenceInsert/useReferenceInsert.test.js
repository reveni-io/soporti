import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useReferenceInsert } from './useReferenceInsert.js'

describe('useReferenceInsert', () => {
  it('names each known field the text uses once, and leaves out the ones no block gives', () => {
    const about = { '@draft.reply': 'what “Write the reply” gives back as reply' }

    const { result } = renderHook(() => {
      return useReferenceInsert({
        value: '@draft.reply and @draft.reply, not @gone.field',
        about,
        onChange: vi.fn(),
      })
    })

    expect(result.current.used).toEqual(['@draft.reply'])
  })

  it('adds a field after the text with a space only when one is missing', () => {
    const about = { '@draft.reply': 'what “Write the reply” gives back as reply' }
    const onChange = vi.fn()

    const { result, rerender } = renderHook(({ value }) => useReferenceInsert({ value, about, onChange }), {
      initialProps: { value: undefined },
    })

    result.current.insert('@draft.reply')

    rerender({ value: 'Check' })

    result.current.insert('@draft.reply')

    rerender({ value: 'Check ' })

    result.current.insert('@draft.reply')

    expect(result.current.text).toBe('Check ')
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange.mock.calls).toEqual([['@draft.reply'], ['Check @draft.reply'], ['Check @draft.reply']])
  })
})
