import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { usePickLists } from './usePickLists.js'
import { FLOW_BOT_FIELD, FLOW_GUARD_FIELD, FLOW_TEAM_FIELD, FLOW_VIEW_FIELD } from '../../../../../constants.js'

const VIEWS_URL_RE = /\/api\/user\/zendesk\/views$/
const BOTS_URL_RE = /\/api\/bots$/
const GUARDS_URL_RE = /\/api\/user\/guards$/
const TEAMS_URL_RE = /\/api\/user\/shortcut\/teams$/

const AUTH_GET = { method: 'GET', headers: { Authorization: 'Bearer tok' } }

const ZENDESK_NOT_CONNECTED = 'Zendesk is not connected.'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

async function focusWindow() {
  await act(() => window.dispatchEvent(new Event('focus')))
}

describe('usePickLists', () => {
  it('loads a list once however many fields show it', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ views: [{ id: 360001, title: 'Escalations' }] }))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_VIEW_FIELD)
      result.current.show(FLOW_VIEW_FIELD)
    })

    await waitFor(() => {
      expect(result.current.lists[FLOW_VIEW_FIELD]).toEqual({
        config: { views: [{ id: 360001, title: 'Escalations' }] },
        error: null,
      })
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
  })

  it('loads the lists on screen again when the window comes back into focus, keeping the old ones meanwhile', async () => {
    let answerAgain

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ bots: [{ id: 4, name: 'Ops' }] }))
      .mockImplementationOnce(() => new Promise(resolve => (answerAgain = resolve)))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_BOT_FIELD)
    })

    await waitFor(() => {
      expect(result.current.lists[FLOW_BOT_FIELD]).toEqual({ config: { bots: [{ id: 4, name: 'Ops' }] }, error: null })
    })

    await focusWindow()

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(result.current.lists[FLOW_BOT_FIELD]).toEqual({ config: { bots: [{ id: 4, name: 'Ops' }] }, error: null })

    await act(async () => answerAgain(respond({ bots: [{ id: 5, name: 'Billing' }] })))

    expect(result.current.lists[FLOW_BOT_FIELD]).toEqual({
      config: { bots: [{ id: 5, name: 'Billing' }] },
      error: null,
    })
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
  })

  it('leaves a list no field shows for when one shows it again, instead of loading it on focus', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bots: [{ id: 4, name: 'Ops' }] }))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    let hide

    await act(() => {
      hide = result.current.show(FLOW_BOT_FIELD)
    })

    await waitFor(() => {
      return expect(result.current.lists[FLOW_BOT_FIELD]?.config).toEqual({ bots: [{ id: 4, name: 'Ops' }] })
    })

    hide()
    await focusWindow()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(BOTS_URL_RE), AUTH_GET)

    await act(() => {
      result.current.show(FLOW_BOT_FIELD)
    })

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
  })

  it('asks once for a list still loading when the window comes back into focus', async () => {
    let answer

    global.fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => (answer = resolve)))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_VIEW_FIELD)
    })
    await focusWindow()

    await act(async () => answer(respond({ views: [] })))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
    expect(result.current.lists[FLOW_VIEW_FIELD]).toEqual({ config: { views: [] }, error: null })
  })

  it('loads the bots, the guards and the Shortcut teams from their own lists', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_BOT_FIELD)
      result.current.show(FLOW_GUARD_FIELD)
      result.current.show(FLOW_TEAM_FIELD)
    })

    await waitFor(() => expect(Object.keys(result.current.lists)).toHaveLength(3))
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(GUARDS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(3, expect.stringMatching(TEAMS_URL_RE), AUTH_GET)
  })

  it('says why a list cannot be loaded and tries again the next time a field shows it', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: ZENDESK_NOT_CONNECTED }, 500))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    let hide

    await act(() => {
      hide = result.current.show(FLOW_VIEW_FIELD)
    })

    await waitFor(() => {
      return expect(result.current.lists[FLOW_VIEW_FIELD]).toEqual({ config: null, error: ZENDESK_NOT_CONNECTED })
    })

    global.fetch.mockResolvedValue(respond({ views: [] }))
    hide()

    await act(() => {
      result.current.show(FLOW_VIEW_FIELD)
    })

    await waitFor(() => expect(result.current.lists[FLOW_VIEW_FIELD]).toEqual({ config: { views: [] }, error: null }))
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
  })

  it('tries a list on screen that could not be loaded again when the window comes back into focus', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(respond({ error: ZENDESK_NOT_CONNECTED }, 500))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_VIEW_FIELD)
    })

    await waitFor(() => expect(result.current.lists[FLOW_VIEW_FIELD]?.error).toBe(ZENDESK_NOT_CONNECTED))

    global.fetch.mockResolvedValueOnce(respond({ views: [{ id: 360001, title: 'Escalations' }] }))
    await focusWindow()

    await waitFor(() => {
      expect(result.current.lists[FLOW_VIEW_FIELD]).toEqual({
        config: { views: [{ id: 360001, title: 'Escalations' }] },
        error: null,
      })
    })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
  })

  it('keeps a list it has when loading it again on focus fails, and tries again on the next focus', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ bots: [{ id: 4, name: 'Ops' }] }))
      .mockResolvedValueOnce(respond({ error: 'Soporti is restarting.' }, 503))
      .mockResolvedValueOnce(respond({ bots: [{ id: 5, name: 'Billing' }] }))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => {
      result.current.show(FLOW_BOT_FIELD)
    })

    await waitFor(() => {
      return expect(result.current.lists[FLOW_BOT_FIELD]?.config).toEqual({ bots: [{ id: 4, name: 'Ops' }] })
    })

    await focusWindow()

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))

    await act(async () => {})

    expect(result.current.lists[FLOW_BOT_FIELD]).toEqual({ config: { bots: [{ id: 4, name: 'Ops' }] }, error: null })

    await focusWindow()

    await waitFor(() => {
      return expect(result.current.lists[FLOW_BOT_FIELD]?.config).toEqual({ bots: [{ id: 5, name: 'Billing' }] })
    })
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch.mock.calls).toEqual([
      [expect.stringMatching(BOTS_URL_RE), AUTH_GET],
      [expect.stringMatching(BOTS_URL_RE), AUTH_GET],
      [expect.stringMatching(BOTS_URL_RE), AUTH_GET],
    ])
  })

  it('logs out when the session is no longer valid', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    const { result } = renderHook(() => usePickLists('tok', onLogout))

    await act(() => {
      result.current.show(FLOW_BOT_FIELD)
    })

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.lists).toEqual({})
  })
})
