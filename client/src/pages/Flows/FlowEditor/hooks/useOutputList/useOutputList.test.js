import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOutputList } from './useOutputList.js'

describe('useOutputList', () => {
  it('starts with no fields and adds the first free name', async () => {
    const onChange = vi.fn()

    const { result } = renderHook(() => useOutputList({ value: undefined, onChange }))

    expect(result.current.rows).toEqual([])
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

  it('keeps the id of each field that stays, whether a field before it is removed or renamed', () => {
    const { result, rerender } = renderHook(({ value }) => useOutputList({ value, onChange: vi.fn() }), {
      initialProps: { value: ['reason', 'urgency', 'order'] },
    })

    const [reason, urgency, order] = result.current.rows

    rerender({ value: ['urgency', 'order'] })

    expect(result.current.rows).toEqual([urgency, order])

    rerender({ value: ['topic', 'order', 'field_1'] })

    expect(result.current.rows).toEqual([
      { id: urgency.id, name: 'topic' },
      order,
      { id: expect.any(Number), name: 'field_1' },
    ])
    expect(new Set(result.current.rows.map(row => row.id)).size).toBe(3)
    expect(result.current.rows.map(row => row.id)).not.toContain(reason.id)
  })

  it('says a name is taken only when another field has it, and offers no name once there are three', () => {
    const { result } = renderHook(() => useOutputList({ value: ['reason', 'urgency', 'order'], onChange: vi.fn() }))

    expect(result.current.isTakenBy(0, 'urgency')).toBe(true)
    expect(result.current.isTakenBy(0, 'reason')).toBe(false)
    expect(result.current.nextName).toBeNull()
  })
})
