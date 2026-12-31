import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useInstantDraft } from './useInstantDraft.js'

describe('useInstantDraft', () => {
  it('keeps each instant once, in order of version and second', () => {
    const { result } = renderHook(() => useInstantDraft())

    act(() => result.current.add({ version: 1, second: 9, scene: null }))
    act(() => result.current.add({ version: 1, second: 3, scene: null }))
    act(() => result.current.add({ version: 1, second: 9, scene: null }))

    expect(result.current.instants).toEqual([
      { version: 1, second: 3, scene: null },
      { version: 1, second: 9, scene: null },
    ])
  })

  it('takes at most five instants and says when it is full', () => {
    const { result } = renderHook(() => useInstantDraft())

    for (const second of [1, 2, 3, 4, 5, 6]) act(() => result.current.add({ version: 1, second, scene: null }))

    expect(result.current.instants.map(instant => instant.second)).toEqual([1, 2, 3, 4, 5])
    expect(result.current.isFull).toBe(true)
  })

  it('removes one instant', () => {
    const { result } = renderHook(() => useInstantDraft())

    for (const second of [1, 2]) act(() => result.current.add({ version: 1, second, scene: null }))
    act(() => result.current.remove({ version: 1, second: 2 }))

    expect(result.current.instants).toEqual([{ version: 1, second: 1, scene: null }])
  })

  it('sends its instants with the message and drops only those once it is accepted, so a later one stays', async () => {
    let accept
    const sendMessage = vi.fn(() => new Promise(resolve => (accept = resolve)))
    const { result } = renderHook(() => useInstantDraft())

    act(() => result.current.add({ version: 2, second: 4, scene: { id: 'hook', title: 'Hook' } }))

    let sending

    act(() => {
      sending = result.current.sendWith({ text: 'Bigger', attachments: [] }, sendMessage)
    })
    act(() => result.current.add({ version: 2, second: 9, scene: null }))
    await act(async () => {
      accept(true)
      expect(await sending).toBe(true)
    })

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(sendMessage).toHaveBeenCalledWith({ text: 'Bigger', attachments: [], instants: [{ version: 2, second: 4 }] })
    expect(result.current.instants).toEqual([{ version: 2, second: 9, scene: null }])
  })

  it('sends the instants it holds when the message goes out, without one removed after Send was pressed', async () => {
    const sendMessage = vi.fn().mockResolvedValue(true)
    const { result } = renderHook(() => useInstantDraft())

    for (const second of [3, 9]) act(() => result.current.add({ version: 1, second, scene: null }))

    const pressed = result.current

    act(() => result.current.remove({ version: 1, second: 3 }))
    await act(() => pressed.sendWith({ text: 'Hold it longer.', attachments: [] }, sendMessage))

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(sendMessage).toHaveBeenCalledWith({
      text: 'Hold it longer.',
      attachments: [],
      instants: [{ version: 1, second: 9 }],
    })
    expect(result.current.instants).toEqual([])
  })

  it('keeps its instants when the message is refused', async () => {
    const sendMessage = vi.fn().mockResolvedValue(false)
    const { result } = renderHook(() => useInstantDraft())

    act(() => result.current.add({ version: 1, second: 3, scene: null }))

    await act(async () => {
      expect(await result.current.sendWith({ text: '', attachments: [] }, sendMessage)).toBe(false)
    })

    expect(result.current.instants).toEqual([{ version: 1, second: 3, scene: null }])
  })
})
