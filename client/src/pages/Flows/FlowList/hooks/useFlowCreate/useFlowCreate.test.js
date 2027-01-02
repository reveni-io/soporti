import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { ROUTES } from '../../../../../router/constants.js'
import { useFlowCreate } from './useFlowCreate.js'

const FLOWS_URL_RE = /\/api\/flows$/

const FLOW_ID_PARAM = ':flowId'

const ROUTER = { wrapper: FlowsRouter }

function FlowsRouter({ children }) {
  return createElement(MemoryRouter, { initialEntries: [ROUTES.FLOWS] }, children)
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function useCreatorAndPath(options) {
  return { creator: useFlowCreate(options), path: useLocation().pathname }
}

describe('useFlowCreate', () => {
  it('creates the flow and opens it', async () => {
    const draft = { name: 'New flow', graph: { blocks: [], lines: [] } }

    global.fetch = vi.fn().mockResolvedValue(respond({ flow: { id: 9 } }, 201))

    const { result } = renderHook(() => useCreatorAndPath({ token: 'tok', onLogout: vi.fn() }), ROUTER)

    await act(() => result.current.creator.handleCreate(draft))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOWS_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual(draft)
    expect(result.current.path).toBe(ROUTES.FLOW.replace(FLOW_ID_PARAM, '9'))
    expect(result.current.creator.error).toBeNull()
  })

  it('says why the flow could not be created, and logs out when the session is gone', async () => {
    const draft = { name: 'New flow', graph: { blocks: [], lines: [] } }
    const onLogout = vi.fn()

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: 'Failed.' }, 500))
      .mockResolvedValueOnce(respond({ error: 'Unauthorized' }, 401))

    const { result } = renderHook(() => useCreatorAndPath({ token: 'tok', onLogout }), ROUTER)

    await act(() => result.current.creator.handleCreate(draft))

    expect(result.current.creator.error).toBe('Failed.')
    expect(result.current.creator.isTemplateError).toBe(false)
    expect(result.current.path).toBe(ROUTES.FLOWS)

    await act(() => result.current.creator.handleCreate(draft))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)])).toEqual([
      [expect.stringMatching(FLOWS_URL_RE), draft],
      [expect.stringMatching(FLOWS_URL_RE), draft],
    ])
  })

  it('says when the flow that could not be created came from a template', async () => {
    const draft = { name: 'Triage and tell the team', graph: { blocks: [], lines: [] } }
    const refusal = 'You can have up to 20 flows. Delete one you no longer use to make another.'

    global.fetch = vi.fn().mockResolvedValue(respond({ error: refusal }, 422))

    const { result } = renderHook(() => useCreatorAndPath({ token: 'tok', onLogout: vi.fn() }), ROUTER)

    await act(() => result.current.creator.handleCreate(draft, { isTemplate: true }))

    expect(result.current.creator.error).toBe(refusal)
    expect(result.current.creator.isTemplateError).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual(draft)
  })
})
