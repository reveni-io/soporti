import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProfileField from './ProfileField.jsx'

describe('ProfileField', () => {
  it('explains the selected profile', () => {
    render(<ProfileField profile="tech" onChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Tech' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Detailed code, architecture, and file paths.')).toBeInTheDocument()
  })

  it('reports the profile that was picked', async () => {
    const onChange = vi.fn()
    render(<ProfileField profile="tech" onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Support' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('support')
  })
})
