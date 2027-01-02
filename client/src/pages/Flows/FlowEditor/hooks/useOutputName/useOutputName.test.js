import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useOutputName } from './useOutputName.js'

describe('useOutputName', () => {
  it('renames only to a valid name that no other field has', async () => {
    const onRename = vi.fn()
    const isTaken = candidate => candidate === 'summary'

    const { result } = renderHook(() => useOutputName({ name: 'answer', isTaken, onRename }))

    await act(() => result.current.handleChange('Summary'))

    expect(result.current).toMatchObject({ text: 'summary', isInvalid: true })

    await act(() => result.current.handleChange('2nd'))

    expect(result.current).toMatchObject({ text: '2nd', isInvalid: true })

    await act(() => result.current.handleChange('Reply Text'))

    expect(onRename).toHaveBeenCalledTimes(1)
    expect(onRename).toHaveBeenCalledWith('reply_text')
  })

  it('shows the new name when the field is renamed from outside', async () => {
    const { result, rerender } = renderHook(
      ({ name }) => useOutputName({ name, isTaken: () => false, onRename: vi.fn() }),
      { initialProps: { name: 'answer' } }
    )

    await act(() => result.current.handleChange('2nd'))

    rerender({ name: 'reply' })

    expect(result.current).toEqual({ text: 'reply', isInvalid: false, handleChange: expect.any(Function) })
  })
})
