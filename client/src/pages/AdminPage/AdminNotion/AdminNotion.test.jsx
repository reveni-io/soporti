import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminNotion from './AdminNotion.jsx'

beforeEach(() => {
  vi.restoreAllMocks()
})

const EMPTY_INDEX = { pages: 0, rows: 0, syncing: false, lastSyncAt: null, lastError: null, unread: [] }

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

  it('shows the search index and the pages with sub-pages the integration cannot read, closed', async () => {
    const index = {
      pages: 1250,
      rows: 340,
      syncing: true,
      lastSyncAt: '2026-12-09T12:00:00.000Z',
      lastError: null,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2, blocks: [] }],
    }
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true, index }))

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('1250')).toBeInTheDocument()
    expect(screen.getByText('Database rows').nextSibling).toHaveTextContent('340')
    expect(screen.getByText(/indexing now/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /reveni\s*2 unread/i })).toHaveAttribute('aria-expanded', 'false')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('opens a page into a link to each unread block in Notion named after its section, without asking the server again', async () => {
    const blocks = [
      { id: 'aa-1', url: 'https://app.notion.com/p/root#aa1', section: 'Q4 plan' },
      { id: 'bb-2', url: 'https://app.notion.com/p/root#bb2', section: 'Logistics' },
      { id: 'cc-3', url: 'https://app.notion.com/p/root#cc3', section: 'Logistics' },
      { id: 'dd-4', url: 'https://app.notion.com/p/root#dd4', section: null },
    ]
    const index = {
      ...EMPTY_INDEX,
      pages: 3,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 4, blocks }],
    }
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true, index }))
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    const toggle = await screen.findByRole('button', { name: /reveni/i })
    expect(screen.queryByRole('link', { name: 'After Q4 plan' })).not.toBeInTheDocument()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['After Q4 plan', 'https://app.notion.com/p/root#aa1'],
      ['After Logistics (1)', 'https://app.notion.com/p/root#bb2'],
      ['After Logistics (2)', 'https://app.notion.com/p/root#cc3'],
      ['Untitled block', 'https://app.notion.com/p/root#dd4'],
    ])
    expect(global.fetch).toHaveBeenCalledTimes(1)

    await user.click(toggle)
    expect(screen.queryByRole('link', { name: 'After Q4 plan' })).not.toBeInTheDocument()
  })

  it('says the blocks of a page come with the next refresh when they are not listed yet', async () => {
    const index = {
      ...EMPTY_INDEX,
      unread: [{ id: 'root-id', title: 'Reveni', url: 'https://app.notion.com/p/root', unreadBlocks: 2, blocks: [] }],
    }
    global.fetch = vi.fn().mockResolvedValue(mockGet({ tokenConfigured: true, index }))
    const user = userEvent.setup()

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    await user.click(await screen.findByRole('button', { name: /reveni/i }))

    expect(screen.getByText('Listed after the next refresh.')).toBeInTheDocument()
  })

  it('shows the error in the search index section and keeps the rest of the page when the index cannot be read', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ tokenConfigured: true, index: null, indexError: 'Failed to read the search index.' }),
    })

    render(<AdminNotion token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Failed to read the search index.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Search index' })).toBeInTheDocument()
    expect(screen.getByText('configured')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save token/i })).toBeInTheDocument()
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
