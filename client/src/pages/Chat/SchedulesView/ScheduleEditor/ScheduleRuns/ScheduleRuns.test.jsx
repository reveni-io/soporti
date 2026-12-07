import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ScheduleRuns from './ScheduleRuns.jsx'

const RUNS = [
  { id: 'run-2', excerpt: '12 merchants had failed payments.', createdAt: '2026-12-02T08:00:00Z' },
  { id: 'run-1', excerpt: null, createdAt: '2026-12-01T08:00:00Z' },
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ScheduleRuns', () => {
  it('lists each run in the schedule timezone and opens its conversation', async () => {
    const onOpen = vi.fn()
    render(
      <ScheduleRuns
        runs={RUNS}
        loading={false}
        error={null}
        isRunning={false}
        timezone="Europe/Madrid"
        onOpen={onOpen}
      />
    )

    const [latest, previous] = screen.getAllByRole('button')
    expect(within(latest).getByText('12 merchants had failed payments.')).toBeInTheDocument()
    expect(within(latest).getByText('Today 09:00')).toBeInTheDocument()
    expect(within(previous).getByText('Answer saved')).toBeInTheDocument()
    expect(within(previous).getByText('Yesterday 09:00')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /12 merchants/ }))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith('run-2')
  })

  it('shows the run in progress above the previous ones', () => {
    render(<ScheduleRuns runs={RUNS} loading={false} error={null} isRunning timezone="UTC" onOpen={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Running now…')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows the hint and the running note it is given', () => {
    render(
      <ScheduleRuns
        runs={RUNS}
        loading={false}
        error={null}
        isRunning
        timezone="UTC"
        hint="the answers land in Ana's chat"
        runningNote="You can leave this page: the answer will be listed here."
        onOpen={vi.fn()}
      />
    )

    expect(screen.getByText("the answers land in Ana's chat")).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('You can leave this page: the answer will be listed here.')
  })

  it('shows only the run in progress when there are no runs yet', () => {
    render(<ScheduleRuns runs={[]} loading={false} error={null} isRunning timezone="UTC" onOpen={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Running now…')
    expect(screen.queryByText(/No runs yet/)).not.toBeInTheDocument()
  })

  it('shows the loading, error and empty states', () => {
    const { rerender } = render(
      <ScheduleRuns runs={[]} loading error={null} isRunning={false} timezone="UTC" onOpen={vi.fn()} />
    )
    expect(screen.getByText('Loading runs…')).toBeInTheDocument()

    rerender(
      <ScheduleRuns
        runs={[]}
        loading={false}
        error="Failed to load the runs"
        isRunning={false}
        timezone="UTC"
        onOpen={vi.fn()}
      />
    )
    expect(screen.getByText('Failed to load the runs')).toBeInTheDocument()

    rerender(<ScheduleRuns runs={[]} loading={false} error={null} isRunning={false} timezone="UTC" onOpen={vi.fn()} />)
    expect(screen.getByText('No runs yet. Run it now to see what the answer looks like.')).toBeInTheDocument()
  })
})
