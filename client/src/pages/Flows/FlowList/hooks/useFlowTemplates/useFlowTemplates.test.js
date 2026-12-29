import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlowTemplates } from './useFlowTemplates.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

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

    const { result } = renderHook(() => useFlowTemplates('tok'))
    await waitFor(() => expect(result.current.templates).toHaveLength(FLOW_TEMPLATES.length + 1))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/flows\/templates$/)
    const [shared, ...builtIn] = result.current.templates
    expect(shared).toMatchObject({ key: 'a1', name: 'Legal replies', about: 'Answers legal emails.' })
    expect(shared.uses).toBe('Shared in Soporti')
    expect(shared.build()).toBe(GRAPH)
    expect(builtIn).toEqual(FLOW_TEMPLATES)
  })
})
