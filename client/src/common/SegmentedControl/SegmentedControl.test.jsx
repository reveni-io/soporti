import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SegmentedControl from './SegmentedControl.jsx'

const OPTIONS = [
  { value: 'support', label: 'Support', icon: 'headset' },
  { value: 'tech', label: 'Tech' },
]

describe('SegmentedControl', () => {
  it('marks the selected option as pressed', () => {
    render(<SegmentedControl label="Profile" options={OPTIONS} value="tech" onChange={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Profile' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tech' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Support' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('reports the option that was picked', async () => {
    const onChange = vi.fn()

    render(<SegmentedControl label="Profile" options={OPTIONS} value="tech" onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Support' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('support')
  })

  it('shows the count next to an option that has one', () => {
    const options = [
      { value: 'open', label: 'Open', count: 12 },
      { value: 'all', label: 'All', count: 0 },
      { value: 'none', label: 'None' },
    ]

    render(<SegmentedControl label="Which pull requests" options={options} value="open" onChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Open 12' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'All 0' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'None' })).toBeInTheDocument()
  })

  it('sets apart the count of an option that calls for attention', () => {
    const options = [
      { value: 'open', label: 'Open', count: 12 },
      { value: 'attention', label: 'Needs attention', count: 4, isAlert: true },
    ]

    render(<SegmentedControl label="Which pull requests" options={options} value="open" onChange={vi.fn()} />)

    expect(screen.getByText('4')).toHaveClass('segmented__count', 'segmented__count--alert')
    expect(screen.getByText('12')).not.toHaveClass('segmented__count--alert')
  })
})
