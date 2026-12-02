import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SchedulesPanel from './SchedulesPanel.jsx'

const NOW = new Date('2026-12-02T10:00:00Z')

const DIGEST = {
  id: 1,
  title: 'Failed payments digest',
  question: 'Which payments failed?',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  timezone: 'UTC',
  paused: false,
  running: false,
  lastStatus: 'ok',
  nextRunAt: '2026-12-03T09:00:00Z',
}

const REFUNDS = {
  id: 2,
  title: null,
  question: 'Refund tickets this week\nGroup them by theme.',
  frequency: 'hourly',
  hour: 0,
  minute: 15,
  timezone: 'UTC',
  paused: false,
  running: false,
  lastStatus: 'error',
  nextRunAt: '2026-12-02T10:15:00Z',
}

const CHURN = {
  id: 3,
  title: 'Monthly churn',
  question: 'Who stopped?',
  frequency: 'monthly',
  hour: 8,
  minute: 0,
  monthDay: 1,
  timezone: 'UTC',
  paused: true,
  running: false,
  lastStatus: null,
  nextRunAt: '2027-01-01T08:00:00Z',
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SchedulesPanel', () => {
  it('lists each scheduled query with its cadence, status and next run', () => {
    render(
      <MemoryRouter initialEntries={['/schedules/2']}>
        <SchedulesPanel
          schedules={[DIGEST, REFUNDS, CHURN]}
          loading={false}
          error={null}
          unsavedIds={['1']}
          isEditorOpen
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('3 of 20 · sorted by next run')).toBeInTheDocument()

    const digest = screen.getByRole('link', { name: /Failed payments digest/ })
    expect(digest).toHaveAttribute('href', '/schedules/1')
    expect(within(digest).getByText('Daily at 09:00')).toBeInTheDocument()
    expect(within(digest).getByText('Tomorrow')).toBeInTheDocument()
    expect(within(digest).getByRole('img', { name: 'Unsaved changes' })).toBeInTheDocument()

    const refunds = screen.getByRole('link', { name: /Refund tickets this week/ })
    expect(refunds).toHaveAttribute('aria-current', 'page')
    expect(within(refunds).getByText('Last run failed · Hourly at :15')).toBeInTheDocument()
    expect(within(refunds).getByText('in 15 min')).toBeInTheDocument()
    expect(within(refunds).queryByRole('img', { name: 'Unsaved changes' })).not.toBeInTheDocument()

    const churn = screen.getByRole('link', { name: /Monthly churn/ })
    expect(within(churn).getByText('Paused · Monthly on day 1 at 08:00')).toBeInTheDocument()
    expect(within(churn).queryByText(/Jan/)).not.toBeInTheDocument()
  })

  it('shows a running query without a next run', () => {
    render(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[{ ...DIGEST, running: true }]}
          loading={false}
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )

    const row = screen.getByRole('link', { name: /Failed payments digest/ })
    expect(within(row).getByText('Running now…')).toBeInTheDocument()
    expect(within(row).queryByText('Tomorrow')).not.toBeInTheDocument()
  })

  it('starts a new scheduled query', async () => {
    const onCreate = vi.fn()
    render(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[DIGEST]}
          loading={false}
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={onCreate}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'New' }))

    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('disables new scheduled queries once the limit is reached', () => {
    const schedules = Array.from({ length: 20 }, (_, index) => ({ ...DIGEST, id: index + 1 }))
    render(
      <MemoryRouter>
        <SchedulesPanel
          schedules={schedules}
          loading={false}
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )

    const button = screen.getByRole('button', { name: 'New' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'You can have up to 20 scheduled queries. Delete one to make room.')
  })

  it('shows the loading, error and empty states', () => {
    const { rerender } = render(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[]}
          loading
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[]}
          loading={false}
          error="Failed to load the scheduled queries"
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load the scheduled queries')

    rerender(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[]}
          loading={false}
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed={false}
          onOpenSidebar={vi.fn()}
          onExpandSidebar={vi.fn()}
        />
      </MemoryRouter>
    )
    expect(screen.getByText('No scheduled queries yet.')).toBeInTheDocument()
  })

  it('expands the collapsed sidebar', async () => {
    const onExpandSidebar = vi.fn()
    render(
      <MemoryRouter>
        <SchedulesPanel
          schedules={[]}
          loading={false}
          error={null}
          unsavedIds={[]}
          isEditorOpen={false}
          onCreate={vi.fn()}
          isSidebarCollapsed
          onOpenSidebar={vi.fn()}
          onExpandSidebar={onExpandSidebar}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }))

    expect(onExpandSidebar).toHaveBeenCalledTimes(1)
  })
})
