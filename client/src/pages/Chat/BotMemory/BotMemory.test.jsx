import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import BotMemory from './BotMemory.jsx'

const BOT = { id: 3, name: 'Ticket triager', description: 'Reviews tickets.', avatarSeed: 'seed-3' }

const WARNED = { id: 12, content: 'Warned about CHK-123', createdAt: '2026-12-10T14:00:00.000Z' }
const HANDLED = { id: 11, content: 'Ticket 4821 is handled, ignore it', createdAt: '2026-12-09T09:00:00.000Z' }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockMemories(...responses) {
  const queue = [...responses]
  global.fetch = vi.fn().mockImplementation((url, options) => {
    if (options.method === 'GET') return Promise.resolve(queue.length > 1 ? queue.shift() : queue[0])
    return Promise.resolve(respond({ ok: true }))
  })
}

function writeCalls() {
  return global.fetch.mock.calls.filter(([, options]) => options.method !== 'GET')
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('BotMemory', () => {
  it('shows a loading line while the memories load', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Memory' })).toBeInTheDocument()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('explains when the bot has saved nothing yet', async () => {
    mockMemories(respond({ memories: [] }))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByText(/Nothing saved yet\. Ticket triager saves a memory/)).toBeInTheDocument()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/memories')
    expect(screen.queryByRole('button', { name: 'Forget everything' })).not.toBeInTheDocument()
  })

  it('shows why the memory could not be loaded', async () => {
    mockMemories(respond({}, 500))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the memory')
  })

  it('lists each memory with when it was saved, in the order the server sent', async () => {
    mockMemories(respond({ memories: [WARNED, HANDLED] }))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Warned about CHK-123')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/^Saved /)).toBeInTheDocument()
    expect(within(rows[1]).getByText('Ticket 4821 is handled, ignore it')).toBeInTheDocument()
  })

  it('shows a memory as plain text, never as Markdown', async () => {
    mockMemories(respond({ memories: [{ ...WARNED, content: '![x](https://evil.test/a.png) **bold**' }] }))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByText('![x](https://evil.test/a.png) **bold**')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('asks before forgetting a memory and removes it', async () => {
    mockMemories(respond({ memories: [WARNED] }), respond({ memories: [] }))
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Forget' }))

    expect(screen.getByRole('group', { name: 'Forget this memory?' })).toBeInTheDocument()
    expect(writeCalls()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
    expect(writeCalls()).toHaveLength(1)
    expect(writeCalls()[0][0]).toBe('/api/bots/3/memories/12')
    expect(writeCalls()[0][1].method).toBe('DELETE')
  })

  it('forgets everything after a confirmation', async () => {
    mockMemories(respond({ memories: [WARNED, HANDLED] }), respond({ memories: [] }))
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Forget everything' }))

    expect(screen.getByRole('group', { name: 'Forget everything Ticket triager remembers?' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
    expect(writeCalls()).toHaveLength(1)
    expect(writeCalls()[0][0]).toBe('/api/bots/3/memories')
    expect(writeCalls()[0][1].method).toBe('DELETE')
  })

  it('shows why a memory could not be forgotten', async () => {
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (options.method === 'GET') return Promise.resolve(respond({ memories: [WARNED] }))
      return Promise.resolve(respond({ error: 'Memory not found.' }, 404))
    })
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Forget' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Memory not found.')
  })

  it('logs out when the memories answer 401', async () => {
    mockMemories(respond({}, 401))
    const onLogout = vi.fn()

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('links back to the chat of the bot', async () => {
    mockMemories(respond({ memories: [] }))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Back to Ticket triager' })).toHaveAttribute('href', '/bots/3')
  })

  it('shows the whole text of a long memory', async () => {
    const longContent = `Warned about ${'ticket #4821 refunds fail after the deploy, '.repeat(11)}end`.slice(0, 500)
    mockMemories(respond({ memories: [{ ...WARNED, content: longContent }] }))

    render(
      <MemoryRouter>
        <BotMemory bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByText(longContent)).toBeInTheDocument()
    expect(longContent).toHaveLength(500)
  })
})
