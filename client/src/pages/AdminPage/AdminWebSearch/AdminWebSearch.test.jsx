import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminWebSearch from './AdminWebSearch.jsx'

beforeEach(() => {
  vi.restoreAllMocks()
})

function mockGet({ provider = 'tavily', tavily = false, firecrawl = false } = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      provider,
      providers: [
        { id: 'tavily', label: 'Tavily', apiKeyConfigured: tavily },
        { id: 'firecrawl', label: 'Firecrawl', apiKeyConfigured: firecrawl },
      ],
    }),
  }
}

function okJson(body) {
  return { ok: true, status: 200, json: async () => body }
}

function overallStatus() {
  return within(screen.getByRole('heading', { name: 'Web search' }).closest('section'))
}

function providerSection(name) {
  return within(screen.getByRole('heading', { name }).closest('section'))
}

describe('AdminWebSearch', () => {
  it('shows web search as configured when the active provider has a key', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ provider: 'firecrawl', firecrawl: true }))

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByRole('combobox', { name: 'Web search provider' })).toHaveValue('firecrawl')
    expect(overallStatus().getByText('configured')).toBeInTheDocument()
    expect(providerSection('Firecrawl').getByText('configured')).toBeInTheDocument()
    expect(providerSection('Tavily').getByText('not configured')).toBeInTheDocument()
  })

  it('shows web search as not configured when only the inactive provider has a key', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet({ provider: 'firecrawl', tavily: true }))

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)

    await screen.findByRole('combobox', { name: 'Web search provider' })
    expect(overallStatus().getByText('not configured')).toBeInTheDocument()
    expect(providerSection('Tavily').getByText('configured')).toBeInTheDocument()
  })

  it('warns that queries are sent to the provider and explains how to get each key', async () => {
    global.fetch = vi.fn().mockResolvedValue(mockGet())

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText(/sent to the provider picked below/)).toBeInTheDocument()
    expect(providerSection('Tavily').getByText('app.tavily.com')).toBeInTheDocument()
    expect(providerSection('Tavily').getByPlaceholderText('tvly-...')).toBeInTheDocument()
    expect(providerSection('Firecrawl').getByText('firecrawl.dev')).toBeInTheDocument()
    expect(providerSection('Firecrawl').getByPlaceholderText('fc-...')).toBeInTheDocument()
  })

  it('switches the active provider', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ provider: 'tavily', firecrawl: true }))
      .mockResolvedValueOnce(okJson({ provider: 'firecrawl' }))
    const user = userEvent.setup()

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)
    const select = await screen.findByRole('combobox', { name: 'Web search provider' })
    expect(overallStatus().getByText('not configured')).toBeInTheDocument()

    await user.selectOptions(select, 'firecrawl')
    await user.click(screen.getByRole('button', { name: 'Save provider' }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(overallStatus().getByText('configured')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/web-search/provider')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ provider: 'firecrawl' })
  })

  it('saves a key for its own provider and clears the input (write-only)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce(okJson({ apiKeyConfigured: true }))
    const user = userEvent.setup()

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('combobox', { name: 'Web search provider' })

    const input = screen.getByPlaceholderText('fc-...')
    await user.type(input, 'fc-newkey')
    await user.click(screen.getByRole('button', { name: 'Save Firecrawl key' }))

    expect(await providerSection('Firecrawl').findByText('configured')).toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(providerSection('Tavily').getByText('not configured')).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls[1]
    expect(url).toContain('/api/admin/config/web-search/providers/firecrawl/api-key')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ apiKey: 'fc-newkey' })
  })

  it('removes a key', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet({ tavily: true }))
      .mockResolvedValueOnce(okJson({ apiKeyConfigured: false }))
    const user = userEvent.setup()

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('combobox', { name: 'Web search provider' })

    await user.click(providerSection('Tavily').getByRole('button', { name: /remove/i }))

    expect(await overallStatus().findByText('not configured')).toBeInTheDocument()
    expect(global.fetch.mock.calls[1][0]).toContain('/api/admin/config/web-search/providers/tavily/api-key')
    expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({ apiKey: '' })
  })

  it('surfaces a key validation error from the server', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(mockGet())
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'That does not look like a valid API key.' }),
      })
    const user = userEvent.setup()

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)
    await screen.findByRole('combobox', { name: 'Web search provider' })

    await user.type(screen.getByPlaceholderText('tvly-...'), 'tvly-bad')
    await user.click(screen.getByRole('button', { name: 'Save Tavily key' }))

    expect(await screen.findByText('That does not look like a valid API key.')).toBeInTheDocument()
  })

  it('shows an error when the settings cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Failed to read the web search settings.' }),
    })

    render(<AdminWebSearch token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Failed to read the web search settings.')).toBeInTheDocument()
  })

  it('logs out on a 401', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) })
    const onLogout = vi.fn()

    render(<AdminWebSearch token="tok" onLogout={onLogout} />)

    await vi.waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })
})
