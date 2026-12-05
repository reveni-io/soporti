import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import RollingNumber from './RollingNumber.jsx'

const originalMatchMedia = window.matchMedia

afterEach(() => {
  window.matchMedia = originalMatchMedia
})

describe('RollingNumber', () => {
  it('starts the visible count at zero while screen readers get the final value', () => {
    const { container } = render(<RollingNumber value={48213} />)

    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('0')
    expect(screen.getByText('48,213', { selector: '.rolling-number__final' })).toBeInTheDocument()
  })

  it('formats the value with the requested decimals', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true })

    const { container } = render(<RollingNumber value={0.8} decimals={1} />)

    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('0.8')
    expect(screen.getByText('0.8', { selector: '.rolling-number__final' })).toBeInTheDocument()
  })
})
