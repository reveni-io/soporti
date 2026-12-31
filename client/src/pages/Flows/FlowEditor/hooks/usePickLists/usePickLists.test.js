import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { usePickLists } from './usePickLists.js'

const VIEWS_URL_RE = /\/api\/user\/zendesk\/views$/
const BOTS_URL_RE = /\/api\/bots$/
const GUARDS_URL_RE = /\/api\/user\/guards$/
const TEAMS_URL_RE = /\/api\/user\/shortcut\/teams$/
const AUTH_GET = { method: 'GET', headers: { Authorization: 'Bearer tok' } }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('usePickLists', () => {
  it('loads a list once however many times it is asked for', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ views: [{ id: 360001, title: 'Escalations' }] }))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => result.current.load('view'))

    await act(() => result.current.load('view'))

    expect(result.current.lists.view).toEqual({
      config: { views: [{ id: 360001, title: 'Escalations' }] },
      error: null,
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
  })

  it('loads a list again after the window comes back into focus, keeping the old one meanwhile', async () => {
    let answerAgain

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ bots: [{ id: 4, name: 'Ops' }] }))
      .mockImplementationOnce(() => new Promise(resolve => (answerAgain = resolve)))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => result.current.load('bot'))

    act(() => window.dispatchEvent(new Event('focus')))

    act(() => {
      result.current.load('bot')
    })

    expect(result.current.lists.bot).toEqual({ config: { bots: [{ id: 4, name: 'Ops' }] }, error: null })

    await act(async () => answerAgain(respond({ bots: [{ id: 5, name: 'Billing' }] })))

    expect(result.current.lists.bot).toEqual({ config: { bots: [{ id: 5, name: 'Billing' }] }, error: null })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
  })

  it('loads the bots, the guards and the Shortcut teams from their own lists', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => result.current.load('bot'))

    await act(() => result.current.load('guard'))

    await act(() => result.current.load('team'))

    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(BOTS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(GUARDS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(3, expect.stringMatching(TEAMS_URL_RE), AUTH_GET)
  })

  it('says why a list cannot be loaded and tries again the next time it is asked for', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Zendesk is not connected.' }, 500))

    const { result } = renderHook(() => usePickLists('tok', vi.fn()))

    await act(() => result.current.load('view'))

    expect(result.current.lists.view).toEqual({ config: null, error: 'Zendesk is not connected.' })

    global.fetch.mockResolvedValue(respond({ views: [] }))

    await act(() => result.current.load('view'))

    expect(result.current.lists.view).toEqual({ config: { views: [] }, error: null })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(VIEWS_URL_RE), AUTH_GET)
  })

  it('logs out when the session is no longer valid', async () => {
    const onLogout = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    const { result } = renderHook(() => usePickLists('tok', onLogout))

    await act(() => result.current.load('bot'))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(result.current.lists).toEqual({})
  })
})
