import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useCheckedText } from './useCheckedText.js'

function isShort(text) {
  return text.length <= 3
}

describe('useCheckedText', () => {
  it('hands on only the text that passes the check and keeps the rest to itself', async () => {
    const onChange = vi.fn()

    const { result } = renderHook(() => useCheckedText({ value: 'abc', isValid: isShort, onChange }))

    await act(() => result.current.handleChange('abcd'))

    expect(result.current).toMatchObject({ text: 'abcd', isInvalid: true })

    await act(() => result.current.handleChange('ab'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('ab')
  })

  it('hands on any text when there is no check, and shows a value changed from outside', async () => {
    const onChange = vi.fn()

    const { result, rerender } = renderHook(({ value }) => useCheckedText({ value, onChange }), {
      initialProps: { value: undefined },
    })

    expect(result.current).toMatchObject({ text: '', isInvalid: false })

    await act(() => result.current.handleChange('any text at all'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('any text at all')

    rerender({ value: 'from outside' })

    expect(result.current).toMatchObject({ text: 'from outside', isInvalid: false })
  })
})
