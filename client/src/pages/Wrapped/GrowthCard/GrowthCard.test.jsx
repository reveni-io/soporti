import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import GrowthCard from './GrowthCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('GrowthCard', () => {
  it('draws the weekly runs and labels the first, record and last weeks', () => {
    const { container } = render(<GrowthCard wrapped={wrappedFixture} tone="night" />)

    expect(screen.getByRole('heading', { name: 'It caught on.' })).toBeInTheDocument()
    expect(screen.getByText('From 40 runs in the first week to 520 in the last one.')).toBeInTheDocument()
    expect(container.querySelectorAll('.growth-card__dot')).toHaveLength(6)
    expect(container.querySelector('.growth-card__dot--record')).toHaveAttribute('cy', '10')
    expect(screen.getByText('640 · record week')).toBeInTheDocument()
    expect(screen.getByText('3 Mar')).toBeInTheDocument()
    expect(screen.getByText('23 Jun')).toBeInTheDocument()
    expect(screen.getByText('Between 6 and 14 different people used it every week since 24 March.')).toBeInTheDocument()
  })

  it('describes every plotted week for screen readers', () => {
    render(<GrowthCard wrapped={wrappedFixture} tone="night" />)

    const chart = screen.getByRole('img')
    expect(chart.getAttribute('aria-label')).toMatch(
      /^Runs per week: 40 in the week of 3 Mar, 120 in the week of 24 Mar/
    )
    expect(chart.getAttribute('aria-label')).toMatch(/520 in the week of 23 Jun$/)
  })
})
