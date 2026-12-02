import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SchedulesIntro from './SchedulesIntro.jsx'

const HEALTHY = { id: 1, paused: false, running: false, lastStatus: 'ok' }
const FAILING = { id: 2, paused: false, running: false, lastStatus: 'error' }

describe('SchedulesIntro', () => {
  it('asks to pick a scheduled query and creates a new one', async () => {
    const onCreate = vi.fn()
    render(
      <SchedulesIntro schedules={[HEALTHY]} loading={false} error={null} onCreate={onCreate} onPickExample={vi.fn()} />
    )

    expect(screen.getByRole('heading', { name: 'Pick a scheduled query' })).toBeInTheDocument()
    expect(screen.getByText('Choose one from the list to edit it, pause it or run it now.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'New scheduled query' }))

    expect(onCreate).toHaveBeenCalledTimes(1)
  })

  it('points out how many scheduled queries need a look', () => {
    const { rerender } = render(
      <SchedulesIntro
        schedules={[HEALTHY, FAILING]}
        loading={false}
        error={null}
        onCreate={vi.fn()}
        onPickExample={vi.fn()}
      />
    )
    expect(screen.getByText(/One of them needs a look\./)).toBeInTheDocument()

    rerender(
      <SchedulesIntro
        schedules={[FAILING, { ...FAILING, id: 3 }]}
        loading={false}
        error={null}
        onCreate={vi.fn()}
        onPickExample={vi.fn()}
      />
    )
    expect(screen.getByText(/2 of them need a look\./)).toBeInTheDocument()
  })

  it('explains scheduled queries and offers examples when there are none', async () => {
    const onPickExample = vi.fn()
    render(
      <SchedulesIntro schedules={[]} loading={false} error={null} onCreate={vi.fn()} onPickExample={onPickExample} />
    )

    expect(screen.getByRole('heading', { name: 'Questions that ask themselves' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Failed payments digest/ }))

    expect(onPickExample).toHaveBeenCalledTimes(1)
    expect(onPickExample).toHaveBeenCalledWith(expect.objectContaining({ title: 'Failed payments digest' }))
  })

  it('stays blank while loading or when the list failed to load', () => {
    const { rerender } = render(
      <SchedulesIntro schedules={[]} loading error={null} onCreate={vi.fn()} onPickExample={vi.fn()} />
    )
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()

    rerender(<SchedulesIntro schedules={[]} loading={false} error="Nope" onCreate={vi.fn()} onPickExample={vi.fn()} />)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})
