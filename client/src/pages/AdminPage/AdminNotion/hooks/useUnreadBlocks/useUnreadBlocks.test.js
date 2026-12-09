import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useUnreadBlocks } from './useUnreadBlocks.js'

const PAGE = { id: '1c0d0fd3-3443-494d-8db8-a9065405b9aa', url: 'https://app.notion.com/p/docs' }

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('useUnreadBlocks', () => {
  it('loads nothing until asked, then links each unread block to its place in the page', async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse({ blockIds: ['3f2a0000-aaaa-bbbb-cccc-000000000001'] }))

    const { result } = renderHook(() => useUnreadBlocks({ token: 'tok', page: PAGE, onLogout: vi.fn() }))

    expect(result.current.blocks).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()

    await act(() => result.current.load())

    expect(result.current.blocks).toEqual([
      {
        id: '3f2a0000-aaaa-bbbb-cccc-000000000001',
        url: 'https://app.notion.com/p/docs#3f2a0000aaaabbbbcccc000000000001',
      },
    ])
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toContain(
      '/api/admin/config/notion/pages/1c0d0fd3-3443-494d-8db8-a9065405b9aa/unread-blocks'
    )
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('logs out on a 401', async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse({}, 401))
    const onLogout = vi.fn()

    const { result } = renderHook(() => useUnreadBlocks({ token: 'expired', page: PAGE, onLogout }))

    await act(() => result.current.load())

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })
})
