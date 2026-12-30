import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlowTemplates } from './useFlowTemplates.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const TEMPLATES_URL_RE = /\/api\/flows\/templates$/
const GRAPH = { blocks: [{ id: 'a', type: 'gmail_emails' }], lines: [] }

describe('useFlowTemplates', () => {
  it('puts the flows an admin shared before the ones that come with Soporti', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        templates: [{ id: 'a1', name: 'Legal replies', about: 'Answers legal emails.', graph: GRAPH }],
      }),
    })

    const { result } = renderHook(() => useFlowTemplates('tok', vi.fn()))

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.templates).toHaveLength(FLOW_TEMPLATES.length + 1)

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(TEMPLATES_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })

    const [shared, ...builtIn] = result.current.templates

    expect(shared).toMatchObject({ key: 'a1', name: 'Legal replies', about: 'Answers legal emails.' })
    expect(shared.uses).toBe('Shared in Soporti')
    expect(shared.build()).toBe(GRAPH)
    expect(builtIn).toEqual(FLOW_TEMPLATES)
  })

  it('keeps the ones that come with Soporti when the shared ones cannot load, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const { result } = renderHook(() => useFlowTemplates('tok', onLogout))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.templates).toEqual(FLOW_TEMPLATES)
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })
})
