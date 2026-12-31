import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import BotSkills from './BotSkills.jsx'

const BOT = { id: 3, name: 'Ticket triager', description: 'Reviews tickets.', avatarSeed: 'seed-3' }

const DISPUTES = {
  id: 2,
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  updatedAt: '2026-12-30T10:00:00.000Z',
}
const URGENT = {
  id: 5,
  name: 'urgent-tickets',
  whenToUse: 'When asked which new tickets are urgent.',
  updatedAt: '2026-12-29T09:00:00.000Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockSkills(...responses) {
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

describe('BotSkills', () => {
  it('shows a loading line while the skills load', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Skills' })).toBeInTheDocument()
    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('explains the three times the bot saves a skill when it has none yet', async () => {
    mockSkills(respond({ skills: [] }))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(
      await screen.findByText(
        'No skills yet. Ticket triager saves one when you ask it to always do something a certain way, when you correct how it did a task, or when you ask it for the same kind of task a second time.'
      )
    ).toBeInTheDocument()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/skills')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('shows why the skills could not be loaded', async () => {
    mockSkills(respond({}, 500))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the skills')
  })

  it('lists each skill with when the bot uses it and when it last changed, in the order the server sent', async () => {
    mockSkills(respond({ skills: [DISPUTES, URGENT] }))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('disputes-summary')).toBeInTheDocument()
    expect(within(rows[0]).getByText('When asked for the weekly disputes summary.')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/^Changed /)).toBeInTheDocument()
    expect(within(rows[1]).getByText('urgent-tickets')).toBeInTheDocument()
  })

  it('opens a skill from its name', async () => {
    mockSkills(respond({ skills: [DISPUTES, URGENT] }))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'disputes-summary' })).toHaveAttribute(
      'href',
      '/bots/3/skills/disputes-summary'
    )
  })

  it('shows the opened skill under its name, with a link back to the skills', async () => {
    global.fetch = vi.fn().mockImplementation(url => {
      if (url === '/api/bots/3/skills') return Promise.resolve(respond({ skills: [DISPUTES] }))
      return Promise.resolve(respond({ skill: { ...DISPUTES, instructions: 'Answer with a table.' } }))
    })

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} skillName="disputes-summary" token="tok" onClose={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'disputes-summary' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Skills' })).toHaveAttribute('href', '/bots/3/skills')
    expect(await screen.findByRole('textbox', { name: 'Instructions' })).toHaveValue('Answer with a table.')
  })

  it('goes back to the skills after saving one and shows the list as it is now', async () => {
    const renamed = { ...DISPUTES, name: 'disputes-report' }
    const lists = [respond({ skills: [DISPUTES] }), respond({ skills: [renamed] })]
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (options.method === 'PUT') return Promise.resolve(respond({ skill: renamed }))
      if (url === '/api/bots/3/skills') return Promise.resolve(lists.length > 1 ? lists.shift() : lists[0])
      return Promise.resolve(respond({ skill: { ...DISPUTES, instructions: 'Answer with a table.' } }))
    })
    const onClose = vi.fn()
    const user = userEvent.setup()

    const { rerender } = render(
      <MemoryRouter>
        <BotSkills bot={BOT} skillName="disputes-summary" token="tok" onClose={onClose} />
      </MemoryRouter>
    )
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'disputes-report')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    rerender(
      <MemoryRouter>
        <BotSkills bot={BOT} skillName={null} token="tok" onClose={onClose} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'disputes-report' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'disputes-summary' })).not.toBeInTheDocument()
  })

  it('goes back to the skills on cancel', async () => {
    global.fetch = vi.fn().mockImplementation(url => {
      if (url === '/api/bots/3/skills') return Promise.resolve(respond({ skills: [DISPUTES] }))
      return Promise.resolve(respond({ skill: { ...DISPUTES, instructions: 'Answer with a table.' } }))
    })
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} skillName="disputes-summary" token="tok" onClose={onClose} />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks before deleting a skill and removes it', async () => {
    mockSkills(respond({ skills: [DISPUTES] }), respond({ skills: [] }))
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Delete' }))

    expect(screen.getByRole('group', { name: 'Delete the skill disputes-summary?' })).toBeInTheDocument()
    expect(writeCalls()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText(/^No skills yet\./)).toBeInTheDocument()
    expect(writeCalls()).toHaveLength(1)
    expect(writeCalls()[0][0]).toBe('/api/bots/3/skills/disputes-summary')
    expect(writeCalls()[0][1].method).toBe('DELETE')
  })

  it('shows why a skill could not be deleted, such as while viewing Soporti as another user', async () => {
    const refusal = 'This is not available while you are viewing Soporti as another user.'
    global.fetch = vi.fn().mockImplementation((url, options) => {
      if (options.method === 'GET') return Promise.resolve(respond({ skills: [DISPUTES] }))
      return Promise.resolve(respond({ error: refusal }, 403))
    })
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal)
    expect(screen.getByText('disputes-summary')).toBeInTheDocument()
  })

  it('logs out when the skills answer 401', async () => {
    mockSkills(respond({}, 401))
    const onLogout = vi.fn()

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('links back to the chat of the bot', async () => {
    mockSkills(respond({ skills: [] }))

    render(
      <MemoryRouter>
        <BotSkills bot={BOT} token="tok" />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Back to Ticket triager' })).toHaveAttribute('href', '/bots/3')
  })
})
