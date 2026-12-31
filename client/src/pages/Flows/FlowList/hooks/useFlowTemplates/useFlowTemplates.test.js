import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlowTemplates } from './useFlowTemplates.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const TEMPLATES_URL_RE = /\/api\/flows\/templates$/

describe('useFlowTemplates', () => {
  it('puts the flows an admin shared before the ones that come with Soporti', async () => {
    const graph = { blocks: [{ id: 'a', type: 'gmail_emails', values: {} }], lines: [] }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        return {
          templates: [{ id: 'a1', name: 'Legal replies', about: 'Answers legal emails.', graph }],
        }
      },
    })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowTemplates('tok', onLogout))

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
    expect(shared.build()).toEqual(graph)
    expect(builtIn).toEqual(FLOW_TEMPLATES)
  })

  it('gives a shared schedule the time zone of whoever makes the flow, and keeps one the template set', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'schedule', values: { repeats: 'weekdays', at: '09:00', timezone: '' } },
        { id: 'b', type: 'schedule', values: { repeats: 'weekdays', at: '18:00', timezone: 'America/Lima' } },
      ],
      lines: [],
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ templates: [{ id: 'a1', name: 'Morning', about: 'Every morning.', graph }] }),
    })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowTemplates('tok', onLogout))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(TEMPLATES_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(result.current.templates[0].build().blocks.map(block => block.values.timezone)).toEqual([
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      'America/Lima',
    ])
  })

  it('keeps the ones that come with Soporti when the shared ones cannot load', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Down.' }) })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useFlowTemplates('tok', onLogout))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(TEMPLATES_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(result.current.templates).toEqual(FLOW_TEMPLATES)
    expect(onLogout).not.toHaveBeenCalled()
  })

  it('logs out when the session is gone', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    renderHook(() => useFlowTemplates('tok', onLogout))

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(TEMPLATES_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
  })
})
