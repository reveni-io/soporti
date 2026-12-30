import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BriefOptions from './BriefOptions.jsx'

const FIELDS = { audience: 'customers', language: 'en', format: '16:9', durationSeconds: 45, pace: 'normal' }

describe('BriefOptions', () => {
  it('shows the values of the brief it is given', () => {
    render(<BriefOptions fields={FIELDS} onChange={vi.fn()} />)

    expect(screen.getByRole('radio', { name: 'Wide 16:9' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Length' })).toHaveValue('45')
    expect(screen.getByText('45 s')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Who is it for?' })).toHaveValue('customers')
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
    expect(screen.getByRole('radio', { name: 'Normal' })).toBeChecked()
    expect(screen.getByText('Text stays long enough to read once, with time to spare.')).toBeInTheDocument()
  })

  it('names the formats and reports the one picked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<BriefOptions fields={FIELDS} onChange={onChange} />)

    expect(screen.getByRole('radio', { name: 'Square 1:1' })).not.toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Tall 9:16' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('format', '9:16')
  })

  it('takes any whole number of seconds from 5 to 90', () => {
    const onChange = vi.fn()
    render(<BriefOptions fields={FIELDS} onChange={onChange} />)
    const slider = screen.getByRole('slider', { name: 'Length' })

    fireEvent.change(slider, { target: { value: '72' } })

    expect(slider).toHaveAttribute('min', '5')
    expect(slider).toHaveAttribute('max', '90')
    expect(slider).toHaveAttribute('step', '1')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('durationSeconds', 72)
  })

  it('reports the audience, the language and the pace', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<BriefOptions fields={FIELDS} onChange={onChange} />)

    await user.selectOptions(screen.getByRole('combobox', { name: 'Who is it for?' }), 'developers')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es')
    await user.click(screen.getByRole('radio', { name: 'Fast' }))

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange.mock.calls).toEqual([
      ['audience', 'developers'],
      ['language', 'es'],
      ['pace', 'fast'],
    ])
  })
})
