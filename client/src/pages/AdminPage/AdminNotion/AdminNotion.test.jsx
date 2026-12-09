import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminNotion from './AdminNotion.jsx'

beforeEach(() => {
  vi.restoreAllMocks()
})

const EMPTY_INDEX = { pages: 0, syncing: false, lastSyncAt: null, lastError: null, unread: [] }

function mockGet({ tokenConfigured = false, index = EMPTY_INDEX } = {}) {
  return { ok: true, status: 200, json: async () => ({ tokenConfigured, index }) }
}

describe('AdminNotion', () => {
  it('shows the token status as configured', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true }))

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('configured')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })

  it('shows not configured when there is no token', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet())

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('not configured')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Search index')).not.toBeInTheDocument()
  })

  it('saves a new token and clears the input (write-only)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tokenConfigured: true }) })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)
    await screen.findByText('not configured')

    const input = screen.getByPlaceholderText('ntn_...')
    await user.type(input, 'ntn_newtoken')
    await user.click(screen.getByRole('button', { name: /save token/i }))

    expect(await screen.findByText('configured')).toBeInTheDocument()
    expect(input).toHaveValue('')
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/notion/token')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ token: 'ntn_newtoken' })
  })

  it('removes the token', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ tokenConfigured: true }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tokenConfigured: false }) })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)
    await screen.findByText('configured')

    await user.click(screen.getByRole('button', { name: /remove/i }))

    expect(await screen.findByText('not configured')).toBeInTheDocument()
    expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({ token: '' })
  })

  it('surfaces a token validation error from the server', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'That does not look like a valid Notion token.' }),
      })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)
    await screen.findByText('not configured')

    await user.type(screen.getByPlaceholderText('ntn_...'), 'bad')
    await user.click(screen.getByRole('button', { name: /save token/i }))

    expect(await screen.findByText('That does not look like a valid Notion token.')).toBeInTheDocument()
  })

  it('shows the search index and the pages with sub-pages the integration cannot read', async () => {
    const index = {
      pages: 1250,
      syncing: true,
      lastSyncAt: '2026-12-09T12:00:00.000Z',
      lastError: null,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2 }],
    }
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true, index }))

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('1250')).toBeInTheDocument()
    expect(screen.getByText(/indexing now/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reveni' })).toHaveAttribute('href', 'https://app.notion.com/p/root')
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument()
  })

  it('links each unread block of a page to its place in Notion once its blocks are shown', async () => {
    const index = {
      ...EMPTY_INDEX,
      pages: 3,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2 }],
    }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ tokenConfigured: true, index }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ blockIds: ['aa-1', 'bb-2'] }) })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: /show blocks/i }))

    expect(await screen.findByRole('link', { name: 'Block 1' })).toHaveAttribute(
      'href',
      'https://app.notion.com/p/root#aa1'
    )
    expect(screen.getByRole('link', { name: 'Block 2' })).toHaveAttribute('href', 'https://app.notion.com/p/root#bb2')
    expect(screen.queryByRole('button', { name: /show blocks/i })).not.toBeInTheDocument()
    expect(global.fetch.mock.calls[1][0]).toContain('/api/admin/config/notion/pages/root-id/unread-blocks')
  })

  it('says so when a page has no unread blocks left', async () => {
    const index = {
      ...EMPTY_INDEX,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2 }],
    }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ tokenConfigured: true, index }))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ blockIds: [] }) })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: /show blocks/i }))

    expect(await screen.findByText('None left')).toBeInTheDocument()
  })

  it('shows why the blocks of a page could not be read', async () => {
    const index = {
      ...EMPTY_INDEX,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2 }],
    }
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ tokenConfigured: true, index }))
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: 'Notion page not found.' }) })
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: /show blocks/i }))

    expect(await screen.findByText('Notion page not found.')).toBeInTheDocument()
  })

  it('shows why the last refresh failed', async () => {
    const index = { ...EMPTY_INDEX, lastError: 'Notion API POST /search failed (401)' }
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true, index }))

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(
      await screen.findByText(/the last refresh failed: notion api post \/search failed \(401\)/i)
    ).toBeInTheDocument()
  })

  it('logs out on a 401', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })

    render(<AdminNotion token="expired" onLogout={onLogout} />)

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalled()
    })
  })
})
