import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRefreshedPorts } from './useRefreshedPorts.js'
import { FLOW_NO_PORT, FLOW_YES_PORT } from '../../../../constants.js'

const { updateNodeInternals } = vi.hoisted(() => ({ updateNodeInternals: vi.fn() }))

vi.mock('@xyflow/react', () => ({
  useUpdateNodeInternals: function useUpdateNodeInternals() {
    return updateNodeInternals
  },
}))

describe('useRefreshedPorts', () => {
  it('measures the dots of a block again only when one is added or taken away', () => {
    const yes = { id: FLOW_YES_PORT, label: 'Yes' }
    const no = { id: FLOW_NO_PORT, label: 'No' }

    const { rerender } = renderHook(({ ports }) => useRefreshedPorts('g', ports), { initialProps: { ports: [yes] } })

    rerender({ ports: [{ ...yes, label: 'Sure' }] })

    expect(updateNodeInternals).not.toHaveBeenCalled()

    rerender({ ports: [yes, no] })

    expect(updateNodeInternals).toHaveBeenCalledTimes(1)
    expect(updateNodeInternals).toHaveBeenCalledWith('g')
  })
})
