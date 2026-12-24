import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useSourceNames } from './useSourceNames.js'

describe('useSourceNames', () => {
  it('names a source after its integration, or after its id while they load or when it is gone', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ integrations: [{ id: 'notion', name: 'Notion' }] }),
    })
    const onLogout = vi.fn()

    const { result } = renderHook(() => useSourceNames('tok', onLogout))

    expect(result.current.nameOf('integration:notion')).toBe('notion')
    await waitFor(() => expect(result.current.nameOf('integration:notion')).toBe('Notion'))
    expect(result.current.nameOf('integration:gone')).toBe('gone')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})
