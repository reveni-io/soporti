import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import RoutinesPanel from './RoutinesPanel.jsx'

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>
}

const BOT = { id: 3, name: 'Ticket triager', avatarSeed: 'seed-3', avatarStyle: null, unreadCount: 0 }

const SWEEP = {
  id: 9,
  title: 'Daily ticket sweep',
  frequency: 'weekdays',
  hour: 17,
  minute: 0,
  timezone: 'UTC',
  paused: false,
  running: false,
  lastStatus: 'ok',
  nextRunAt: '2026-12-03T17:00:00Z',
}

const REMINDER = {
  ...SWEEP,
  id: 10,
  title: 'Launch reminder',
  frequency: 'once',
  runDate: '2026-12-10',
  paused: true,
}

const PROPS = {
  bot: BOT,
  routines: [SWEEP, REMINDER],
  loading: false,
  error: null,
  unsavedIds: [],
  isEditorOpen: false,
  isSidebarCollapsed: false,
  onOpenSidebar: vi.fn(),
  onExpandSidebar: vi.fn(),
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('RoutinesPanel', () => {
  it('has a way back to the bot and counts its routines', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Routines' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Ticket triager' })).toHaveAttribute('href', '/bots/3')
    expect(screen.getByText('2 of 10 · sorted by next run')).toBeInTheDocument()
  })

  it('shows the unread count of the bot beside its name', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} bot={{ ...BOT, unreadCount: 2 }} />
      </MemoryRouter>
    )

    expect(
      within(screen.getByRole('link', { name: 'Back to Ticket triager' })).getByLabelText('2 new')
    ).toBeInTheDocument()
  })

  it('links each routine to its own page and marks the ones with unsaved changes', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} unsavedIds={['10']} />
      </MemoryRouter>
    )

    const list = screen.getByRole('navigation', { name: 'Routines' })
    expect(within(list).getByRole('link', { name: /Daily ticket sweep/ })).toHaveAttribute('href', '/bots/3/routines/9')
    expect(within(list).getByRole('link', { name: /Launch reminder/ })).toHaveAttribute('href', '/bots/3/routines/10')
    expect(within(list).getAllByRole('img', { name: 'Unsaved changes' })).toHaveLength(1)
  })

  it('goes back to the bot on click', async () => {
    render(
      <MemoryRouter initialEntries={['/bots/3/routines']}>
        <RoutinesPanel {...PROPS} />
        <LocationProbe />
      </MemoryRouter>
    )
    expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/routines')

    await userEvent.click(screen.getByRole('link', { name: 'Back to Ticket triager' }))

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots\/3$/)
  })

  it('says it is loading', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} routines={[]} loading />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('shows why the routines could not be loaded when there are none to show', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} routines={[]} error="Failed to load the routines" />
      </MemoryRouter>
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load the routines')
  })

  it('tells where to create the first routine', () => {
    render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} routines={[]} />
      </MemoryRouter>
    )

    expect(
      screen.getByText('No routines yet. Ask Ticket triager in its chat to do something on a schedule.')
    ).toBeInTheDocument()
  })

  it('hides itself on a phone while the editor is open', () => {
    const { container } = render(
      <MemoryRouter>
        <RoutinesPanel {...PROPS} isEditorOpen />
      </MemoryRouter>
    )

    expect(container.firstChild).toHaveClass('routines-panel--editor-open')
  })
})
