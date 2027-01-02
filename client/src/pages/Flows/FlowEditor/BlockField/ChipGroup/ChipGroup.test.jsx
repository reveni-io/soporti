import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChipGroup from './ChipGroup.jsx'

describe('ChipGroup', () => {
  it('marks the options that are on and picks the one pressed', async () => {
    const onPick = vi.fn()

    render(
      <ChipGroup
        label="Wait for"
        options={[
          { value: 'day', name: '1 day' },
          { value: 'hour', name: '1 hour' },
        ]}
        isOn={value => value === 'day'}
        onPick={onPick}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: '1 hour' }))

    expect(screen.getByRole('group', { name: 'Wait for' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 day' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '1 hour' })).toHaveAttribute('aria-pressed', 'false')
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('hour')
  })
})
