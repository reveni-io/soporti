import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FLOW_ID_PARAM, ROUTES } from '../../../../../router/constants.js'
import { FLOW_RUN_PARAM } from '../../../../../constants.js'
import { useRunSelection } from './useRunSelection.js'

const RUNS_PATH = ROUTES.FLOW_RUNS.replace(FLOW_ID_PARAM, 3)

function routerAt(entry) {
  return function Router({ children }) {
    return createElement(MemoryRouter, { initialEntries: [entry] }, children)
  }
}

describe('useRunSelection', () => {
  it('shows the latest run from its first step, and the step of a block picked on the diagram', async () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }
    const second = { id: 1, steps: [{ blockId: 'a' }] }

    const { result } = renderHook(() => useRunSelection({ runs: [first, second], reload: vi.fn() }), {
      wrapper: routerAt(RUNS_PATH),
    })

    expect(result.current.run).toBe(first)
    expect(result.current.step).toBe(first.steps[0])

    await act(() => result.current.handleBlockPick('a'))

    expect(result.current.step).toBe(first.steps[2])

    await act(() => result.current.handleBlockPick('z'))

    expect(result.current.step).toBe(first.steps[2])

    await act(() => result.current.handleRunPick(second.id))

    expect(result.current.run).toBe(second)
    expect(result.current.step).toBe(second.steps[0])
  })

  it('opens the run the address names', () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }
    const second = { id: 1, steps: [{ blockId: 'a' }] }

    const { result } = renderHook(() => useRunSelection({ runs: [first, second], reload: vi.fn() }), {
      wrapper: routerAt(`${RUNS_PATH}?${FLOW_RUN_PARAM}=1`),
    })

    expect(result.current.run).toBe(second)
  })

  it('stays on the run whose step was picked when a newer run starts', async () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }
    const newer = { id: 3, steps: [{ blockId: 'a' }, { blockId: 'b' }] }

    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [first], reload: vi.fn() },
      wrapper: routerAt(RUNS_PATH),
    })

    await act(() => result.current.handleStepPick(1))

    rerender({ runs: [newer, first], reload: vi.fn() })

    expect(result.current.run).toBe(first)
    expect(result.current.step).toBe(first.steps[1])
  })

  it('starts a newer run from its first step when no step was picked', () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }
    const newer = { id: 3, steps: [{ blockId: 'a' }, { blockId: 'b' }] }

    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [first], reload: vi.fn() },
      wrapper: routerAt(RUNS_PATH),
    })

    rerender({ runs: [newer, first], reload: vi.fn() })

    expect(result.current.run).toBe(newer)
    expect(result.current.step).toBe(newer.steps[0])
  })

  it('keeps the step within the run, and has none when nothing ran yet', async () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }

    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [first], reload: vi.fn() },
      wrapper: routerAt(RUNS_PATH),
    })

    await act(() => result.current.handleStepPick(2))

    rerender({ runs: [{ ...first, steps: first.steps.slice(0, 1) }], reload: vi.fn() })

    expect(result.current.step).toBe(first.steps[0])

    rerender({ runs: [], reload: vi.fn() })

    expect(result.current.run).toBeNull()
    expect(result.current.step).toBeNull()
  })

  it('loads the runs again and opens the one that just started', async () => {
    const first = { id: 2, steps: [{ blockId: 'a' }, { blockId: 'b' }, { blockId: 'a' }] }

    const started = { id: 3, steps: [] }
    const reload = vi.fn().mockResolvedValue(undefined)

    const { result, rerender } = renderHook(props => useRunSelection(props), {
      initialProps: { runs: [first], reload },
      wrapper: routerAt(RUNS_PATH),
    })

    await act(() => result.current.handleStarted(started))

    rerender({ runs: [first, started], reload })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledWith()
    expect(result.current.run).toBe(started)
  })
})
