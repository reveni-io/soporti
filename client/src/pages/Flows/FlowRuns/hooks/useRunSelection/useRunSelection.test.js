import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRunSelection } from './useRunSelection.js'

const FIRST = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }
const SECOND = { id: 1, steps: [{ blockId: 'a' }] }

describe('useRunSelection', () => {
  it('shows the latest run from its first step, and the step of a block picked on the diagram', () => {
    const { result } = renderHook(() => useRunSelection({ runs: [FIRST, SECOND], reload: vi.fn() }))

    expect(result.current.run).toBe(FIRST)
    expect(result.current.step).toBe(FIRST.steps[0])

    act(() => result.current.pickBlock('a'))
    expect(result.current.step).toBe(FIRST.steps[2])

    act(() => result.current.pickBlock('z'))
    expect(result.current.step).toBe(FIRST.steps[2])

    act(() => result.current.pickRun(SECOND.id))
    expect(result.current.run).toBe(SECOND)
    expect(result.current.step).toBe(SECOND.steps[0])
  })

  it('keeps the step within the run, and has none when nothing ran yet', () => {
    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [FIRST], reload: vi.fn() },
    })

    act(() => result.current.pickStep(2))
    rerender({ runs: [{ ...FIRST, steps: FIRST.steps.slice(0, 1) }], reload: vi.fn() })
    expect(result.current.step).toBe(FIRST.steps[0])

    rerender({ runs: [], reload: vi.fn() })
    expect(result.current.run).toBeNull()
    expect(result.current.step).toBeNull()
  })

  it('loads the runs again and opens the one that just started', async () => {
    const started = { id: 3, steps: [] }
    const reload = vi.fn().mockResolvedValue(undefined)
    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [FIRST], reload },
    })

    await act(() => result.current.takeStarted(started))
    rerender({ runs: [FIRST, started], reload })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledWith()
    expect(result.current.run).toBe(started)
  })
})
