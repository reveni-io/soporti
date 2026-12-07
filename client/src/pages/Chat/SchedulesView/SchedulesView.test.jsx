import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useScheduleDrafts } from '../hooks/useScheduleDrafts/useScheduleDrafts.js'
import SchedulesView from './SchedulesView.jsx'

const SCHEDULE = {
  id: 4,
  title: 'Failed payments digest',
  question: 'Which payments failed in the last 24 hours?',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  weekday: null,
  monthDay: null,
  timezone: 'UTC',
  paused: false,
  sharedCount: 0,
  isOwner: true,
  ownerName: 'Me',
  running: false,
  lastStatus: null,
  lastError: null,
  lastRunAt: null,
  nextRunAt: '2026-12-03T09:00:00Z',
}

const REPOS = { repos: [], loading: false, error: null }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serveSchedules(schedules) {
  global.fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/runs')) return respond({ runs: [] })
    if (options.method === 'POST') return respond({ schedule: { ...SCHEDULE, id: 7 } }, 201)
    if (options.method === 'DELETE') return respond({ deleted: true })
    return respond({ schedules })
  })
}

function listView(overrides) {
  return {
    isNewSchedule: false,
    scheduleId: null,
    isJustCreated: false,
    showSchedules: vi.fn(),
    showSchedule: vi.fn(),
    showNewSchedule: vi.fn(),
    ...overrides,
  }
}

function ViewHarness({ view }) {
  const drafts = useScheduleDrafts()

  return (
    <MemoryRouter>
      <SchedulesView
        token="tok"
        onLogout={vi.fn()}
        view={view}
        drafts={drafts}
        integrations={[]}
        repos={REPOS}
        defaultProfile="tech"
        isSidebarCollapsed={false}
        onOpenSidebar={vi.fn()}
        onExpandSidebar={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    </MemoryRouter>
  )
}

beforeEach(() => {
  serveSchedules([SCHEDULE])
})

describe('SchedulesView', () => {
  it('lists the scheduled queries and asks to pick one', async () => {
    render(<ViewHarness view={listView({})} />)

    expect(await screen.findByRole('link', { name: /Failed payments digest/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pick a scheduled query' })).toBeInTheDocument()
  })

  it('opens the editor of the selected scheduled query', async () => {
    render(<ViewHarness view={listView({ scheduleId: 4 })} />)

    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveValue('Failed payments digest')
  })

  it('opens a query shared by a teammate read-only', async () => {
    serveSchedules([{ ...SCHEDULE, id: 8, title: 'Open PRs', sharedCount: 1, isOwner: false, ownerName: 'Ana' }])
    render(<ViewHarness view={listView({ scheduleId: 8 })} />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Open PRs' })).toBeInTheDocument()
    expect(screen.getAllByText('Shared by Ana')).not.toHaveLength(0)
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('says when the selected scheduled query no longer exists', async () => {
    const view = listView({ scheduleId: 99 })
    render(<ViewHarness view={view} />)

    expect(await screen.findByRole('heading', { name: 'This scheduled query is gone' })).toBeInTheDocument()
    expect(screen.getByText('It was deleted, or it is no longer shared with you.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back to the list' }))

    expect(view.showSchedules).toHaveBeenCalledTimes(1)
  })

  it('fills the new scheduled query from an example picked on the empty page', async () => {
    serveSchedules([])
    const view = listView({})
    const { rerender } = render(<ViewHarness view={view} />)

    await userEvent.click(await screen.findByRole('button', { name: /Monthly churn report/ }))

    expect(view.showNewSchedule).toHaveBeenCalledTimes(1)

    rerender(<ViewHarness view={{ ...view, isNewSchedule: true }} />)

    expect(screen.getByRole('textbox', { name: 'Name (optional)' })).toHaveValue('Monthly churn report')
    expect(screen.getByRole('button', { name: /Monthly churn report/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a scheduled query right after creating it', async () => {
    const view = listView({ isNewSchedule: true })
    render(<ViewHarness view={view} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'Which pull requests are stale?')
    await userEvent.click(screen.getByRole('button', { name: 'Create scheduled query' }))

    await waitFor(() => expect(view.showSchedule).toHaveBeenCalledTimes(1))
    expect(view.showSchedule).toHaveBeenCalledWith(7, { isJustCreated: true })
  })

  it('goes back to the list after deleting a scheduled query', async () => {
    const view = listView({ scheduleId: 4 })
    render(<ViewHarness view={view} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    await waitFor(() => expect(view.showSchedules).toHaveBeenCalledTimes(1))
    const deletes = global.fetch.mock.calls.filter(([, options]) => options.method === 'DELETE')
    expect(deletes).toHaveLength(1)
    expect(deletes[0][0]).toContain('/api/schedules/4')
  })
})
