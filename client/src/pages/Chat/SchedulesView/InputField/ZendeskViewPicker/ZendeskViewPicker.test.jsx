import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ZendeskViewPicker from './ZendeskViewPicker.jsx'

const VIEWS = [
  { id: 360001, title: '[Legal] Tickets sin resolver', personal: false },
  { id: 360002, title: '[Legal] Repesca 2026', personal: false },
  { id: 360003, title: 'My open tickets', personal: true },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue(respond({ views: VIEWS, truncated: false }))
})

describe('ZendeskViewPicker', () => {
  it('opens on the views of the zendesk connection when none is picked yet', async () => {
    const onLogout = vi.fn()
    render(<ZendeskViewPicker token="tok" onLogout={onLogout} selected={[]} onChange={vi.fn()} />)

    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /\[Legal\] Repesca 2026/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /My open tickets/ })).toHaveTextContent('Personal')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/user/zendesk/views')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('says some views are missing only when zendesk has more than the list holds', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ views: VIEWS, truncated: true }))
    const { unmount } = render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[]} onChange={vi.fn()} />)

    expect(await screen.findByText(/more active views than Soporti can list/)).toBeInTheDocument()

    unmount()
    global.fetch = vi.fn().mockResolvedValue(respond({ views: VIEWS, truncated: false }))
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[]} onChange={vi.fn()} />)

    expect(await screen.findByRole('button', { name: /My open tickets/ })).toBeInTheDocument()
    expect(screen.queryByText(/more active views than Soporti can list/)).not.toBeInTheDocument()
  })

  it('adds a view with its id as text and its title', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[]} onChange={onChange} />)

    await user.click(await screen.findByRole('button', { name: /\[Legal\] Repesca 2026/ }))

    expect(onChange).toHaveBeenCalledWith([{ id: '360002', title: '[Legal] Repesca 2026' }])
  })

  it('shows the picked views as chips that can be removed, with the list closed', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const selected = [
      { id: '360001', title: '[Legal] Tickets sin resolver' },
      { id: '360002', title: '[Legal] Repesca 2026' },
    ]
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={selected} onChange={onChange} />)

    expect(screen.queryByRole('searchbox', { name: 'Search views' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove the view [Legal] Tickets sin resolver' }))

    expect(onChange).toHaveBeenCalledWith([{ id: '360002', title: '[Legal] Repesca 2026' }])
  })

  it('unpicks a view from the list and filters the list by its title', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const selected = [{ id: '360001', title: '[Legal] Tickets sin resolver' }]
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={selected} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: '+ Add a view' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search views' }), 'legal')

    expect(screen.queryByRole('button', { name: /My open tickets/ })).not.toBeInTheDocument()
    const picked = await screen.findByRole('button', { name: '[Legal] Tickets sin resolver' })
    expect(picked).toHaveAttribute('aria-pressed', 'true')

    await user.click(picked)

    expect(onChange).toHaveBeenCalledWith([])
  })

  it('says when no view matches the search', async () => {
    const user = userEvent.setup()
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[]} onChange={vi.fn()} />)

    await screen.findByRole('button', { name: /Repesca/ })
    await user.type(screen.getByRole('searchbox', { name: 'Search views' }), 'refunds')

    expect(screen.getByText('No view matches.')).toBeInTheDocument()
  })

  it('shows why the views could not be loaded', async () => {
    global.fetch.mockResolvedValue(respond({ error: 'Zendesk is not connected.' }, 404))
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[]} onChange={vi.fn()} />)

    expect(await screen.findByText('Zendesk is not connected.')).toBeInTheDocument()
  })

  it('logs out when the session expired', async () => {
    global.fetch.mockResolvedValue(respond({ error: 'Unauthorized' }, 401))
    const onLogout = vi.fn()
    render(<ZendeskViewPicker token="tok" onLogout={onLogout} selected={[]} onChange={vi.fn()} />)

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('names a picked view without a title by its id', () => {
    render(<ZendeskViewPicker token="tok" onLogout={vi.fn()} selected={[{ id: '42', title: '' }]} onChange={vi.fn()} />)

    expect(screen.getByText('View 42')).toBeInTheDocument()
  })
})
