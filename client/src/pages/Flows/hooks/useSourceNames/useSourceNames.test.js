import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useSourceNames } from './useSourceNames.js'
import { FLOW_INTEGRATION_PREFIX } from '../../../../constants.js'

const INTEGRATIONS_URL_RE = /\/api\/integrations$/

describe('useSourceNames', () => {
  it('names the sources after their integration, or after their id while they load or when one is gone', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ integrations: [{ id: 'notion', name: 'Notion', selectable: true }] }),
    })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useSourceNames('tok', onLogout))

    expect(result.current.describeSources([`${FLOW_INTEGRATION_PREFIX}notion`])).toBe('notion')
    expect(result.current.integrations).toBeNull()
    await waitFor(() => expect(result.current.describeSources([`${FLOW_INTEGRATION_PREFIX}notion`])).toBe('Notion'))
    expect(result.current.integrations).toEqual([{ id: 'notion', name: 'Notion', selectable: true }])
    expect(result.current.describeSources([`${FLOW_INTEGRATION_PREFIX}notion`, `${FLOW_INTEGRATION_PREFIX}gone`])).toBe(
      'Notion, gone'
    )
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(INTEGRATIONS_URL_RE),
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer tok' } })
    )
  })

  it('names every connected source when none was picked, the ones nobody picks included, because the agent reads them all', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        return {
          integrations: [
            { id: 'notion', name: 'Notion', selectable: true },
            { id: 'shopify', name: 'Shopify', selectable: true },
            { id: 'web', name: 'Web', selectable: false },
          ],
        }
      },
    })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useSourceNames('tok', onLogout))

    expect(result.current.describeSources([])).toBe('Every source')
    await waitFor(() => expect(result.current.describeSources([])).toBe('Notion, Shopify, Web'))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(INTEGRATIONS_URL_RE),
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer tok' } })
    )
  })

  it('says why the sources cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Failed to load the integrations.' }),
    })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useSourceNames('tok', onLogout))

    await waitFor(() => expect(result.current.error).toBe('Failed to load the integrations.'))
    expect(result.current.integrations).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(INTEGRATIONS_URL_RE),
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer tok' } })
    )
  })
})
