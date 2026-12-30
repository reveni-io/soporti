import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRefreshedPorts } from './useRefreshedPorts.js'

const { updateNodeInternals } = vi.hoisted(() => ({ updateNodeInternals: vi.fn() }))

vi.mock('@xyflow/react', () => ({ useUpdateNodeInternals: () => updateNodeInternals }))

const YES = { id: 'yes', label: 'Yes' }
const NO = { id: 'no', label: 'No' }

describe('useRefreshedPorts', () => {
  it('measures the dots of a block again only when one is added or taken away', () => {
    const { rerender } = renderHook(({ ports }) => useRefreshedPorts('g', ports), { initialProps: { ports: [YES] } })

    rerender({ ports: [{ ...YES, label: 'Sure' }] })

    expect(updateNodeInternals).not.toHaveBeenCalled()

    rerender({ ports: [YES, NO] })

    expect(updateNodeInternals).toHaveBeenCalledTimes(1)
    expect(updateNodeInternals).toHaveBeenCalledWith('g')
  })
})
