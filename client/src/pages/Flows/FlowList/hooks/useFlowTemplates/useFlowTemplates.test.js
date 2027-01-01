import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFlowTemplates } from './useFlowTemplates.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'
import { FLOW_GMAIL_EMAILS_BLOCK, FLOW_SCHEDULE_BLOCK, SCHEDULE_WEEKDAYS } from '../../../../../constants.js'

const TEMPLATES_URL_RE = /\/api\/flows\/templates$/

describe('useFlowTemplates', () => {
  it('puts the flows an admin shared before the ones that come with Soporti', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK, values: {} }], lines: [] }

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

  it('gives every shared schedule the time zone of whoever makes the flow, and keeps when it runs', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_SCHEDULE_BLOCK, values: { repeats: SCHEDULE_WEEKDAYS, at: '09:00', timezone: '' } },
        {
          id: 'b',
          type: FLOW_SCHEDULE_BLOCK,
          values: { repeats: SCHEDULE_WEEKDAYS, at: '18:00', timezone: 'America/Lima' },
        },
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
    expect(result.current.templates[0].build().blocks.map(block => block.values)).toEqual([
      { repeats: SCHEDULE_WEEKDAYS, at: '09:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      { repeats: SCHEDULE_WEEKDAYS, at: '18:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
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
