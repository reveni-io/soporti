import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ScheduleItems from './ScheduleItems.jsx'

const DIGEST = {
  id: 1,
  title: 'Failed payments digest',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  timezone: 'UTC',
  paused: false,
  running: false,
  lastStatus: 'ok',
  sharedCount: 2,
  isOwner: true,
  nextRunAt: '2026-12-03T09:00:00Z',
}

const SHARED = {
  ...DIGEST,
  id: 2,
  title: 'Churn watch',
  isOwner: false,
  ownerName: 'Bea',
  sharedCount: 0,
}

const ROUTINE = { ...DIGEST, id: 3, title: 'Ticket sweep', sharedCount: undefined, isOwner: undefined }

function pathFor(schedule) {
  return `/things/${schedule.id}`
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ScheduleItems', () => {
  it('links each row to the path it is given and shows its cadence and next run', () => {
    render(
      <MemoryRouter>
        <ScheduleItems schedules={[DIGEST]} unsavedIds={[]} pathFor={pathFor} selectionName="test-selection" />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: /Failed payments digest/ })).toHaveAttribute('href', '/things/1')
    expect(screen.getByText('Daily at 09:00')).toBeInTheDocument()
    expect(screen.getByText('Tomorrow')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Shared with 2 people' })).toBeInTheDocument()
  })

  it('names the owner of a shared one and marks the ones with unsaved changes', () => {
    render(
      <MemoryRouter>
        <ScheduleItems schedules={[DIGEST, SHARED]} unsavedIds={['2']} pathFor={pathFor} selectionName="test" />
      </MemoryRouter>
    )

    expect(screen.getByText('by Bea')).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Unsaved changes' })).toHaveLength(1)
  })

  it('shows neither an owner nor a shared icon for rows that have none, like routines', () => {
    render(
      <MemoryRouter>
        <ScheduleItems schedules={[ROUTINE]} unsavedIds={[]} pathFor={pathFor} selectionName="test" />
      </MemoryRouter>
    )

    expect(screen.queryByText(/^by /)).not.toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows a paused, a failing and a running row by their state', () => {
    const paused = { ...DIGEST, id: 4, title: 'Paused one', paused: true }
    const failing = { ...DIGEST, id: 5, title: 'Failing one', lastStatus: 'error' }
    const running = { ...DIGEST, id: 6, title: 'Running one', running: true }
    render(
      <MemoryRouter>
        <ScheduleItems schedules={[paused, failing, running]} unsavedIds={[]} pathFor={pathFor} selectionName="t" />
      </MemoryRouter>
    )

    expect(screen.getByText('Paused · Daily at 09:00')).toBeInTheDocument()
    expect(screen.getByText('Last run failed · Daily at 09:00')).toBeInTheDocument()
    expect(screen.getByText('Running now…')).toBeInTheDocument()
  })
})
