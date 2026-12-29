import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ROUTINE_FREQUENCY_OPTIONS } from '../../../../constants.js'
import CadencePicker from './CadencePicker.jsx'

const DRAFT = { frequency: 'daily', hour: 9, minute: 0, weekday: 1, monthDay: 1, timezone: 'Europe/Madrid' }

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-11-30T06:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('CadencePicker', () => {
  it('sums up the cadence and lists the next runs in the time zone of the schedule', () => {
    render(<CadencePicker draft={DRAFT} onChange={vi.fn()} />)

    expect(screen.getByText('Daily at 09:00, Madrid time.')).toBeInTheDocument()
    expect(screen.getByText('Today 09:00')).toBeInTheDocument()
    expect(screen.getByText('Tomorrow 09:00')).toBeInTheDocument()
    expect(screen.getByText('Wed 2 Dec 09:00')).toBeInTheDocument()
  })

  it('reports the frequency that was picked, including weekdays', async () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={DRAFT} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Weekdays' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ frequency: 'weekdays' })
  })

  it('reports a new time of the day', () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={DRAFT} onChange={onChange} />)

    fireEvent.change(screen.getByLabelText('At'), { target: { value: '17:30' } })

    expect(onChange).toHaveBeenCalledWith({ hour: 17, minute: 30 })
  })

  it('asks for the weekday of a weekly schedule', async () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={{ ...DRAFT, frequency: 'weekly', weekday: 5 }} onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Fri' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Mon' }))

    expect(onChange).toHaveBeenCalledWith({ weekday: 1 })
  })

  it('asks for the day of a monthly schedule', async () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={{ ...DRAFT, frequency: 'monthly' }} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByLabelText('On day'), '15')

    expect(onChange).toHaveBeenCalledWith({ monthDay: 15 })
  })

  it('asks only for the minute of an hourly schedule', async () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={{ ...DRAFT, frequency: 'hourly' }} onChange={onChange} />)

    expect(screen.queryByLabelText('At')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('At minute'), '15')

    expect(onChange).toHaveBeenCalledWith({ minute: 15 })
  })

  it.each([
    {
      frequency: 'every_15_minutes',
      label: '15 min',
      count: 15,
      start: '5',
      sentence: 'Every 15 minutes from :05, Madrid time.',
    },
    {
      frequency: 'every_30_minutes',
      label: '30 min',
      count: 30,
      start: '20',
      sentence: 'Every 30 minutes from :20, Madrid time.',
    },
  ])(
    'offers the start minutes of $frequency, and the same one in the sentence',
    async ({ frequency, label, count, start, sentence }) => {
      const onChange = vi.fn()
      render(<CadencePicker draft={{ ...DRAFT, frequency, minute: 50 }} onChange={onChange} />)

      expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByLabelText('At')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Starting at')).toHaveValue(start)
      expect(screen.getByLabelText('Starting at').options).toHaveLength(count)
      expect(screen.getByText(sentence)).toBeInTheDocument()

      await userEvent.selectOptions(screen.getByLabelText('Starting at'), '7')

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith({ minute: 7 })
    }
  )

  it('lets the time zone change', async () => {
    const onChange = vi.fn()
    render(<CadencePicker draft={DRAFT} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Time zone' }), 'America/New_York')

    expect(onChange).toHaveBeenCalledWith({ timezone: 'America/New_York' })
  })

  it('offers no one-off option unless the frequencies say so', () => {
    render(<CadencePicker draft={DRAFT} onChange={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Once' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('On')).not.toBeInTheDocument()
  })

  it('shows the day of a one-off routine and reports its changes', () => {
    const onChange = vi.fn()
    const once = { ...DRAFT, frequency: 'once', runDate: '2026-12-02' }
    render(<CadencePicker draft={once} frequencies={ROUTINE_FREQUENCY_OPTIONS} onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Once' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('On')).toHaveValue('2026-12-02')
    expect(screen.getByText('Once on 2026-12-02 at 09:00, Madrid time.')).toBeInTheDocument()
    expect(screen.getByText('Wed 2 Dec 09:00')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('On'), { target: { value: '2026-12-05' } })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ runDate: '2026-12-05' })
  })
})
