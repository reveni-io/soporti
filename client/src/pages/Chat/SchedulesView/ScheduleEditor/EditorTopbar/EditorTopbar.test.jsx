import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import EditorTopbar from './EditorTopbar.jsx'

const SCHEDULE = {
  id: 4,
  isOwner: true,
  paused: false,
  running: false,
  lastStatus: 'ok',
  timezone: 'Europe/Madrid',
  nextRunAt: '2026-12-03T08:00:00Z',
}

const IDLE_EDITOR = {
  pending: null,
  isDirty: false,
  problem: null,
  runNow: vi.fn(),
  togglePaused: vi.fn(),
  remove: vi.fn(),
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('EditorTopbar', () => {
  it('shows the next run in the schedule timezone and runs it now', async () => {
    const runNow = vi.fn()
    render(
      <MemoryRouter>
        <EditorTopbar schedule={SCHEDULE} editor={{ ...IDLE_EDITOR, runNow }} />
      </MemoryRouter>
    )

    expect(screen.getByText('Next run Tomorrow 09:00')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the scheduled queries' })).toHaveAttribute('href', '/schedules')

    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(runNow).toHaveBeenCalledTimes(1)
  })

  it('pauses an active scheduled query from the switch', async () => {
    const togglePaused = vi.fn()
    render(
      <MemoryRouter>
        <EditorTopbar schedule={SCHEDULE} editor={{ ...IDLE_EDITOR, togglePaused }} />
      </MemoryRouter>
    )

    const toggle = screen.getByRole('switch', { name: 'Active' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    await userEvent.click(toggle)

    expect(togglePaused).toHaveBeenCalledTimes(1)
  })

  it('says when a scheduled query is paused or its last run failed', () => {
    const { rerender } = render(
      <MemoryRouter>
        <EditorTopbar schedule={{ ...SCHEDULE, paused: true }} editor={IDLE_EDITOR} />
      </MemoryRouter>
    )
    expect(screen.getByText('Paused · it will not run until you resume it')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Active' })).toHaveAttribute('aria-checked', 'false')

    rerender(
      <MemoryRouter>
        <EditorTopbar schedule={{ ...SCHEDULE, lastStatus: 'error' }} editor={IDLE_EDITOR} />
      </MemoryRouter>
    )
    expect(screen.getByText('Last run failed · Next run Tomorrow 09:00')).toBeInTheDocument()
  })

  it('offers to save and run unsaved changes, and blocks the run while there is a problem', () => {
    const { rerender } = render(
      <MemoryRouter>
        <EditorTopbar schedule={SCHEDULE} editor={{ ...IDLE_EDITOR, isDirty: true }} />
      </MemoryRouter>
    )
    expect(screen.getByRole('button', { name: 'Save and run' })).toBeEnabled()

    rerender(
      <MemoryRouter>
        <EditorTopbar
          schedule={SCHEDULE}
          editor={{ ...IDLE_EDITOR, isDirty: true, problem: 'Write the question first.' }}
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('button', { name: 'Save and run' })).toBeDisabled()
  })

  it('disables the run while the scheduled query is running', () => {
    render(
      <MemoryRouter>
        <EditorTopbar schedule={{ ...SCHEDULE, running: true }} editor={IDLE_EDITOR} />
      </MemoryRouter>
    )

    expect(screen.getByText('Running now…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled()
  })

  it('opens the sharing of the scheduled query for its owner', async () => {
    const onShare = vi.fn()
    render(
      <MemoryRouter>
        <EditorTopbar schedule={SCHEDULE} editor={IDLE_EDITOR} onShare={onShare} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Share' }))

    expect(onShare).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('lets a teammate pause and run a shared query, but not share nor delete it', async () => {
    const runNow = vi.fn()
    const togglePaused = vi.fn()
    render(
      <MemoryRouter>
        <EditorTopbar schedule={{ ...SCHEDULE, isOwner: false }} editor={{ ...IDLE_EDITOR, runNow, togglePaused }} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('switch', { name: 'Active' }))
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(togglePaused).toHaveBeenCalledTimes(1)
    expect(runNow).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('asks before deleting', async () => {
    const remove = vi.fn()
    render(
      <MemoryRouter>
        <EditorTopbar schedule={SCHEDULE} editor={{ ...IDLE_EDITOR, remove }} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('group', { name: 'Delete this scheduled query?' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('goes back where it is told to and shows what it is given after its actions', () => {
    render(
      <MemoryRouter>
        <EditorTopbar
          schedule={SCHEDULE}
          editor={IDLE_EDITOR}
          backTo="/bots/3/routines"
          backLabel="Back to the routines"
        >
          <button type="button">Extra action</button>
        </EditorTopbar>
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Back to the routines' })).toHaveAttribute('href', '/bots/3/routines')
    expect(screen.getByRole('button', { name: 'Extra action' })).toBeInTheDocument()
  })
})
