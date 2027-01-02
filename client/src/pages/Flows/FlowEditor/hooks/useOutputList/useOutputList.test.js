import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOutputList } from './useOutputList.js'

describe('useOutputList', () => {
  it('starts with no fields and adds the first free name', async () => {
    const onChange = vi.fn()

    const { result } = renderHook(() => useOutputList({ value: undefined, onChange }))

    expect(result.current.names).toEqual([])
    expect(result.current.nextName).toBe('field_1')

    await act(() => result.current.handleAdd())

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(['field_1'])
  })

  it('renames and removes one field, leaving the others where they are', async () => {
    const onChange = vi.fn()

    const { result } = renderHook(() => useOutputList({ value: ['reason', 'field_2', 'urgency'], onChange }))

    await act(() => result.current.handleRename(1, 'order'))
    await act(() => result.current.handleRemove(0))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, ['reason', 'order', 'urgency'])
    expect(onChange).toHaveBeenNthCalledWith(2, ['field_2', 'urgency'])
  })

  it('says a name is taken only when another field has it, and offers no name once there are three', () => {
    const { result } = renderHook(() => useOutputList({ value: ['reason', 'urgency', 'order'], onChange: vi.fn() }))

    expect(result.current.isTakenBy(0, 'urgency')).toBe(true)
    expect(result.current.isTakenBy(0, 'reason')).toBe(false)
    expect(result.current.nextName).toBeNull()
  })
})
