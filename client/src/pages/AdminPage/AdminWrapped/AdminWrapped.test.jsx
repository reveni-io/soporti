import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminWrapped from './AdminWrapped.jsx'

const EDITION = { year: 2031, from: '2031-03-03', to: '2031-06-27', timeZone: 'Europe/Lisbon' }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi({ settings = { edition: EDITION, visibleUntil: '' }, save = respond({}) } = {}) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    if ((options.method ?? 'GET') === 'GET') return Promise.resolve(respond(settings))
    return Promise.resolve(typeof save === 'function' ? save(url, options) : save)
  })
}

function requestBody(call) {
  return JSON.parse(call[1].body)
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('AdminWrapped', () => {
  it('shows the live edition and its JSON ready to edit', async () => {
    mockApi()

    render(<AdminWrapped token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('live')).toBeInTheDocument()
    expect(screen.getByText('Edition 2031: 2031-03-03 to 2031-06-27 (Europe/Lisbon).')).toBeInTheDocument()
    expect(JSON.parse(screen.getByRole('textbox', { name: 'Edition JSON' }).value)).toEqual(EDITION)
  })

  it('says there is no edition when none was saved', async () => {
    mockApi({ settings: { edition: null, visibleUntil: '' } })

    render(<AdminWrapped token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('no edition')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Edition JSON' })).toHaveValue('')
  })

  it('saves a pasted edition', async () => {
    const saved = { ...EDITION, year: 2032 }
    mockApi({ settings: { edition: null, visibleUntil: '' }, save: respond({ edition: saved }) })
    render(<AdminWrapped token="tok" onLogout={vi.fn()} />)
    const field = await screen.findByRole('textbox', { name: 'Edition JSON' })

    await userEvent.click(field)
    await userEvent.paste(JSON.stringify(saved))
    await userEvent.click(screen.getByRole('button', { name: 'Save edition' }))

    await waitFor(() => expect(screen.getByText('live')).toBeInTheDocument())
    const puts = global.fetch.mock.calls.filter(call => call[1]?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(puts[0][0]).toBe('/api/admin/config/wrapped/edition')
    expect(requestBody(puts[0])).toEqual({ edition: JSON.stringify(saved) })
  })

  it('shows why an edition was refused', async () => {
    mockApi({
      settings: { edition: null, visibleUntil: '' },
      save: respond({ error: 'The edition is not valid JSON.' }, 400),
    })
    render(<AdminWrapped token="tok" onLogout={vi.fn()} />)

    await userEvent.type(await screen.findByRole('textbox', { name: 'Edition JSON' }), 'nope')
    await userEvent.click(screen.getByRole('button', { name: 'Save edition' }))

    expect(await screen.findByText('The edition is not valid JSON.')).toBeInTheDocument()
  })

  it('saves the last day it can be played', async () => {
    mockApi({ save: respond({ visibleUntil: '2031-08-31' }) })
    const { container } = render(<AdminWrapped token="tok" onLogout={vi.fn()} />)
    await screen.findByText('live')

    await userEvent.type(container.querySelector('input[type="date"]'), '2031-08-31')
    await userEvent.click(screen.getByRole('button', { name: 'Save date' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'No end date' })).toBeInTheDocument())
    const puts = global.fetch.mock.calls.filter(call => call[1]?.method === 'PUT')
    expect(puts).toHaveLength(1)
    expect(puts[0][0]).toBe('/api/admin/config/wrapped/visible-until')
    expect(requestBody(puts[0])).toEqual({ visibleUntil: '2031-08-31' })
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    render(<AdminWrapped token="tok" onLogout={onLogout} />)

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })
})
