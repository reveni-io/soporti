import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BriefOptions from './BriefOptions.jsx'

const FIELDS = {
  audience: 'customers',
  language: 'en',
  format: '16:9',
  durationSeconds: 45,
  pace: 'normal',
  voiceover: false,
}

describe('BriefOptions', () => {
  it('shows the values of the brief it is given', () => {
    render(<BriefOptions fields={FIELDS} isFilling={false} isFilledIn={false} onChange={vi.fn()} />)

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

    render(<BriefOptions fields={FIELDS} isFilling={false} isFilledIn={false} onChange={onChange} />)

    expect(screen.getByRole('radio', { name: 'Square 1:1' })).not.toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Tall 9:16' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('format', '9:16')
  })

  it('takes any whole number of seconds from 5 to 90', () => {
    const onChange = vi.fn()

    render(<BriefOptions fields={FIELDS} isFilling={false} isFilledIn={false} onChange={onChange} />)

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

    render(<BriefOptions fields={FIELDS} isFilling={false} isFilledIn={false} onChange={onChange} />)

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

  it('offers a voiceover, off by default, when a voice can read it', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()

    render(<BriefOptions fields={FIELDS} canSpeak onChange={onChange} />)

    const toggle = screen.getByRole('switch', { name: 'Voiceover' })

    expect(toggle).not.toBeChecked()
    expect(toggle).toHaveAccessibleDescription('Soporti writes the script and reads it aloud. Subtitles included.')

    await user.click(toggle)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('voiceover', true)
  })

  it('shows a voiceover that is on and turns it off', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()

    render(<BriefOptions fields={{ ...FIELDS, voiceover: true }} canSpeak onChange={onChange} />)

    await user.click(screen.getByRole('switch', { name: 'Voiceover' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('voiceover', false)
  })

  it('hides the voiceover when no voice can read it', () => {
    render(<BriefOptions fields={FIELDS} canSpeak={false} onChange={vi.fn()} />)

    expect(screen.queryByRole('switch', { name: 'Voiceover' })).not.toBeInTheDocument()
  })

  it('says while it reads what was written and once it filled the options in', () => {
    const { rerender } = render(<BriefOptions fields={FIELDS} isFilling isFilledIn={false} onChange={vi.fn()} />)

    expect(screen.getByText('Reading what you wrote…')).toBeInTheDocument()

    rerender(<BriefOptions fields={FIELDS} isFilling={false} isFilledIn onChange={vi.fn()} />)

    expect(screen.getByText('Filled in from what you wrote')).toBeInTheDocument()
    expect(screen.queryByText('Reading what you wrote…')).toBeNull()
  })
})
