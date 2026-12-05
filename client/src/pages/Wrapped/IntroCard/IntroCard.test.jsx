import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import IntroCard from './IntroCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('IntroCard', () => {
  it('opens the wrapped with its title and the period it covers', () => {
    render(<IntroCard wrapped={wrappedFixture} tone="night" />)

    expect(screen.getByRole('region', { name: 'Soporti Wrapped' })).toHaveClass('wrapped-card--night')
    expect(screen.getByRole('heading', { name: 'Four months of answers.' })).toBeInTheDocument()
    expect(screen.getByText(/3 March to 27 June 2031\./)).toBeInTheDocument()
  })
})
