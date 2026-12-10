import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RoutineForm from './RoutineForm.jsx'

const ROUTINE = {
  title: 'Queue review',
  instruction: 'Review the new tickets.',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
}

describe('RoutineForm', () => {
  it('fills the fields from the routine', () => {
    render(<RoutineForm routine={ROUTINE} isSaving={false} onSave={vi.fn()} onCancel={vi.fn()} />)

    expect(screen.getByLabelText('Title')).toHaveValue('Queue review')
    expect(screen.getByLabelText('Instruction')).toHaveValue('Review the new tickets.')
    expect(screen.getByRole('button', { name: 'Weekdays' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('saves the edited fields once', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(<RoutineForm routine={ROUTINE} isSaving={false} onSave={onSave} onCancel={vi.fn()} />)

    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), ' Morning sweep ')
    await user.clear(screen.getByLabelText('Instruction'))
    await user.type(screen.getByLabelText('Instruction'), 'Check the queue.')
    await user.click(screen.getByRole('button', { name: 'Daily' }))
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '08:30' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith({
      title: 'Morning sweep',
      instruction: 'Check the queue.',
      frequency: 'daily',
      hour: 8,
      minute: 30,
      weekday: 1,
      monthDay: 1,
      timezone: 'Europe/Madrid',
      date: null,
    })
  })

  it('saves the day of a one-off routine', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    const once = { ...ROUTINE, frequency: 'once', runDate: '2026-12-02' }
    render(<RoutineForm routine={once} isSaving={false} onSave={onSave} onCancel={vi.fn()} />)

    expect(screen.getByLabelText('On')).toHaveValue('2026-12-02')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toMatchObject({ frequency: 'once', date: '2026-12-02' })
  })

  it('disables saving and says why when the title is empty', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(<RoutineForm routine={ROUTINE} isSaving={false} onSave={onSave} onCancel={vi.fn()} />)

    await user.clear(screen.getByLabelText('Title'))

    expect(screen.getByText('Give the routine a title.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('shows that it is saving', () => {
    render(<RoutineForm routine={ROUTINE} isSaving onSave={vi.fn()} onCancel={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })

  it('calls cancel once', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(<RoutineForm routine={ROUTINE} isSaving={false} onSave={vi.fn()} onCancel={onCancel} />)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
