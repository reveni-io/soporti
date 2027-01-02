import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useShareFlowTemplate } from './useShareFlowTemplate.js'

const ADMIN_FLOW_TEMPLATES_PATH = '/api/admin/flow-templates'

describe('useShareFlowTemplate', () => {
  it('shares the picked flow, clears the form and tells the page', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ template: { id: 'a1' } }) })

    const onShared = vi.fn()

    const { result } = renderHook(() => useShareFlowTemplate({ token: 'tok', onLogout: vi.fn(), onShared }))

    expect(result.current.canShare).toBe(false)

    await act(() => {
      result.current.setFlowId('3')
      result.current.setAbout('Answers legal emails.')
    })

    expect(result.current.canShare).toBe(true)

    await act(() => result.current.handleShare())

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(ADMIN_FLOW_TEMPLATES_PATH)
    expect(global.fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer tok' } })
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ flowId: 3, about: 'Answers legal emails.' })
    expect(result.current).toMatchObject({ flowId: '', about: '', error: null, saving: false })
    expect(onShared).toHaveBeenCalledTimes(1)
    expect(onShared).toHaveBeenCalledWith()
  })

  it('keeps what was typed and shows the error when sharing fails', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'Flow not found.' }) })

    const onShared = vi.fn()

    const { result } = renderHook(() => useShareFlowTemplate({ token: 'tok', onLogout: vi.fn(), onShared }))

    await act(() => {
      result.current.setFlowId('9')
      result.current.setAbout('Sums up the day.')
    })

    await act(() => result.current.handleShare())

    expect(result.current).toMatchObject({ flowId: '9', about: 'Sums up the day.', error: 'Flow not found.' })
    expect(onShared).not.toHaveBeenCalled()
  })

  it('logs out instead of showing an error when the session is gone', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })

    const onLogout = vi.fn()

    const { result } = renderHook(() => useShareFlowTemplate({ token: 'tok', onLogout, onShared: vi.fn() }))

    await act(() => result.current.setFlowId('3'))

    await act(() => result.current.handleShare())

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.error).toBeNull()
  })
})
