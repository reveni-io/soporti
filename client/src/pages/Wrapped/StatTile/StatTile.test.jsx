import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import StatTile from './StatTile.jsx'

describe('StatTile', () => {
  it('shows the value over its caption and enters at its step', () => {
    const { container } = render(<StatTile value="65 s" caption="median per diagnosis" step={3} />)

    expect(screen.getByText('65 s')).toHaveClass('stat-tile__value')
    expect(screen.getByText('median per diagnosis')).toHaveClass('stat-tile__caption')
    expect(container.firstChild.style.getPropertyValue('--wrapped-step')).toBe('3')
  })
})
