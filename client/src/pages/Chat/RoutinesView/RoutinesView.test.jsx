import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { useScheduleDrafts } from '../hooks/useScheduleDrafts/useScheduleDrafts.js'
import { useChatView } from '../hooks/useChatView/useChatView.js'
import RoutinesView from './RoutinesView.jsx'

const BOT = { id: 3, name: 'Ticket triager', avatarSeed: 'seed-3', avatarStyle: null, unreadCount: 0 }
const LEGAL = { id: 4, name: 'Legal', avatarSeed: 'legal', avatarStyle: null, unreadCount: 0 }

const SWEEP = {
  id: 9,
  title: 'Daily ticket sweep',
  instruction: 'Review the new tickets.',
  frequency: 'weekdays',
  hour: 17,
  minute: 0,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: false,
  running: false,
  lastStatus: 'ok',
  lastError: null,
  lastRunAt: '2026-12-01T16:00:00Z',
  nextRunAt: '2026-12-03T16:00:00Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serveRoutines(routines) {
  global.fetch = vi.fn().mockImplementation((url, options) => {
    if (options.method === 'GET') return Promise.resolve(respond({ routines }))
    return Promise.resolve(respond({ ok: true }))
  })
}

function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>
}

function Harness({ bot = BOT, bots = [BOT], isBotLoading = false }) {
  const view = useChatView()
  const drafts = useScheduleDrafts()

  return (
    <RoutinesView
      token="tok"
      onLogout={vi.fn()}
      view={view}
      bot={bot}
      bots={bots}
      isBotLoading={isBotLoading}
      drafts={drafts}
      isSidebarCollapsed={false}
      onOpenSidebar={vi.fn()}
      onExpandSidebar={vi.fn()}
    />
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-02T12:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
})

function routineReads() {
  return global.fetch.mock.calls.filter(([url, options]) => options.method === 'GET' && url.endsWith('/routines'))
}

describe('RoutinesView', () => {
  it('lists the routines of the bot and asks to pick one', async () => {
    serveRoutines([SWEEP])

    render(
      <MemoryRouter initialEntries={['/bots/3/routines']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: /Daily ticket sweep/ })).toHaveAttribute(
      'href',
      '/bots/3/routines/9'
    )
    expect(screen.getByRole('heading', { name: 'Pick a routine' })).toBeInTheDocument()
    expect(global.fetch.mock.calls[0][0]).toBe('/api/bots/3/routines')
  })

  it('opens the editor of the routine in the URL', async () => {
    serveRoutines([SWEEP])

    render(
      <MemoryRouter initialEntries={['/bots/3/routines/9']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )

    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Daily ticket sweep')
    expect(screen.queryByRole('heading', { name: 'Pick a routine' })).not.toBeInTheDocument()
  })

  it('offers the other bots of the user to mention in the instruction', async () => {
    serveRoutines([SWEEP])
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/bots/3/routines/9']}>
        <Harness bots={[BOT, LEGAL]} />
      </MemoryRouter>
    )
    await user.type(await screen.findByRole('textbox', { name: 'Instruction' }), ' @')

    expect(screen.getByRole('listbox', { name: 'Bots to mention' })).toHaveTextContent('@Legal')
    expect(screen.getByRole('listbox', { name: 'Bots to mention' })).not.toHaveTextContent('Ticket triager')
  })

  it('opens a routine from the list', async () => {
    serveRoutines([SWEEP])
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <MemoryRouter initialEntries={['/bots/3/routines']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )
    await user.click(await screen.findByRole('link', { name: /Daily ticket sweep/ }))

    expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/routines/9')
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument()
  })

  it('explains that the routine is gone when its id is not in the list', async () => {
    serveRoutines([SWEEP])
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <MemoryRouter initialEntries={['/bots/3/routines/77']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'This routine is gone' })).toBeInTheDocument()
    expect(screen.getByText(/it was a one-time routine that already ran/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the chat' })).toHaveAttribute('href', '/bots/3')

    await user.click(screen.getByRole('button', { name: 'Back to the routines' }))

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots\/3\/routines$/)
  })

  it('goes back to the list after deleting the routine and reloads it', async () => {
    serveRoutines([SWEEP])

    render(
      <MemoryRouter initialEntries={['/bots/3/routines/9']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )
    await screen.findByRole('textbox', { name: 'Title' })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots\/3\/routines$/))
    await waitFor(() => expect(routineReads()).toHaveLength(2))
    expect(global.fetch.mock.calls.filter(([, o]) => o.method === 'DELETE')).toHaveLength(1)
  })

  it('keeps the unsaved changes of a routine while another is open', async () => {
    const reminder = { ...SWEEP, id: 10, title: 'Launch reminder' }
    serveRoutines([SWEEP, reminder])
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <MemoryRouter initialEntries={['/bots/3/routines/9']}>
        <Harness />
        <Location />
      </MemoryRouter>
    )
    fireEvent.change(await screen.findByRole('textbox', { name: 'Title' }), { target: { value: 'Edited' } })
    await act(async () => {
      await user.click(screen.getByRole('link', { name: /Launch reminder/ }))
    })

    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Launch reminder')
    expect(screen.getByRole('img', { name: 'Unsaved changes' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /Daily ticket sweep/ }))

    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Edited')
  })

  it('shows the not found page when the bot is unknown', () => {
    serveRoutines([])

    render(
      <MemoryRouter initialEntries={['/bots/3/routines']}>
        <Harness bot={null} />
        <Location />
      </MemoryRouter>
    )

    expect(screen.getByText('Bot not found.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to bots' })).toBeInTheDocument()
  })

  it('shows loading while the bots load', () => {
    serveRoutines([])

    render(
      <MemoryRouter initialEntries={['/bots/3/routines']}>
        <Harness bot={null} isBotLoading />
        <Location />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })
})
