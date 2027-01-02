import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { FLOW_ID_PARAM, ROUTES } from '../../../../../router/constants.js'
import { useFlowActions } from './useFlowActions.js'

const FLOW_URL_RE = /\/api\/flows\/3$/

const AUTHORIZATION = 'Bearer tok'

const NO_START = 'Add a block that starts the flow.'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function RouterWrapper({ children }) {
  return (
    <MemoryRouter initialEntries={[ROUTES.FLOW.replace(FLOW_ID_PARAM, '3')]}>
      <Routes>
        <Route path="*" element={children} />
      </Routes>
    </MemoryRouter>
  )
}

function CurrentPath() {
  return <p>{useLocation().pathname}</p>
}

function EditorOnlyWrapper({ children }) {
  return (
    <MemoryRouter initialEntries={[ROUTES.FLOW.replace(FLOW_ID_PARAM, '3')]}>
      <Routes>
        <Route path={ROUTES.FLOW} element={children} />
        <Route path="*" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>
  )
}

function useActionsAndPath(options) {
  return { ...useFlowActions(options), path: useLocation().pathname }
}

function useActionsAndNavigate(options) {
  return { ...useFlowActions(options), navigate: useNavigate() }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useFlowActions', () => {
  it('saves what is pending, then turns the flow on', async () => {
    const flow = { id: 3, enabled: false }
    const order = []
    const flush = vi.fn(async () => order.push('flush'))

    global.fetch = vi.fn(async () => {
      order.push('patch')
      return respond({ flow: { ...flow, enabled: true } })
    })

    const { result } = renderHook(() => useFlowActions({ flow, token: 'tok' }), { wrapper: RouterWrapper })

    await act(() => result.current.handleToggle(flush))

    expect(order).toEqual(['flush', 'patch'])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(FLOW_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(AUTHORIZATION)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ enabled: true })
    expect(result.current.isEnabled).toBe(true)
    expect(result.current.notice).toBeNull()
  })

  it('says why the flow cannot be turned on, and logs out when the session is gone', async () => {
    const flow = { id: 3, enabled: false }
    const onLogout = vi.fn()
    const flush = vi.fn().mockResolvedValue(null)

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error: NO_START }, 422))
      .mockResolvedValueOnce(respond({ error: 'Unauthorized' }, 401))

    const { result } = renderHook(() => useFlowActions({ flow, token: 'tok', onLogout }), {
      wrapper: RouterWrapper,
    })

    await act(() => result.current.handleToggle(flush))

    expect(result.current.notice).toBe(NO_START)

    await act(() => result.current.handleToggle(flush))

    const turnOn = {
      method: 'PATCH',
      headers: { Authorization: AUTHORIZATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }

    expect(flush).toHaveBeenCalledTimes(2)
    expect(flush).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(FLOW_URL_RE), turnOn)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(FLOW_URL_RE), turnOn)
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.isEnabled).toBe(false)
  })

  it('says when a save turned the flow off', async () => {
    const flow = { id: 3, enabled: true }

    const { result } = renderHook(() => useFlowActions({ flow, token: 'tok' }), {
      wrapper: RouterWrapper,
    })

    await act(() => result.current.handleSaved({ ...flow, enabled: true }, { isTurnedOff: false }))

    expect(result.current.notice).toBeNull()

    await act(() => result.current.handleSaved({ ...flow, enabled: false }, { isTurnedOff: true }))

    expect(result.current.isEnabled).toBe(false)
    expect(result.current.notice).toBe(
      'The flow is off: this change left it incomplete. Turn it on again to see what is missing.'
    )
  })

  it('shows the flow off without blaming the change when it was turned off elsewhere', async () => {
    const flow = { id: 3, enabled: true }

    const { result } = renderHook(() => useFlowActions({ flow, token: 'tok' }), {
      wrapper: RouterWrapper,
    })

    await act(() => result.current.handleSaved({ ...flow, enabled: false }, { isTurnedOff: false }))

    expect(result.current.isEnabled).toBe(false)
    expect(result.current.notice).toBeNull()
  })

  it('deletes the flow and goes back to the list', async () => {
    const flow = { id: 3, enabled: false }

    global.fetch = vi.fn().mockResolvedValue(respond({ ok: true }))

    const { result } = renderHook(() => useActionsAndPath({ flow, token: 'tok' }), { wrapper: RouterWrapper })

    await act(() => result.current.handleRemove())

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOW_URL_RE), {
      method: 'DELETE',
      headers: { Authorization: AUTHORIZATION },
    })
    expect(result.current.path).toBe(ROUTES.FLOWS)
    expect(result.current.isDeleting).toBe(false)
  })

  it('stays on the page you moved to when a delete started in the editor comes back', async () => {
    const flow = { id: 3, enabled: false }
    const runsPath = ROUTES.FLOW_RUNS.replace(FLOW_ID_PARAM, '3')
    let answerDelete

    global.fetch = vi.fn().mockReturnValue(
      new Promise(resolve => {
        answerDelete = resolve
      })
    )

    const { result } = renderHook(() => useActionsAndNavigate({ flow, token: 'tok' }), {
      wrapper: EditorOnlyWrapper,
    })

    let removing

    act(() => {
      removing = result.current.handleRemove()
    })
    act(() => result.current.navigate(runsPath))

    await act(async () => {
      answerDelete(respond({ ok: true }))
      await removing
    })

    expect(screen.getByText(runsPath)).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOW_URL_RE), {
      method: 'DELETE',
      headers: { Authorization: AUTHORIZATION },
    })
  })
})
