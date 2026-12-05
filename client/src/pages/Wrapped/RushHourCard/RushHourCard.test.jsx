import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import RushHourCard from './RushHourCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('RushHourCard', () => {
  it('names the busiest day and hour of the team', () => {
    render(<RushHourCard wrapped={wrappedFixture} tone="bright" />)

    expect(screen.getByRole('heading', { name: 'Tuesday, around 10.' })).toBeInTheDocument()
    expect(screen.getByText('When the team asks the most. Lisbon time.')).toBeInTheDocument()
    expect(screen.getByText('Busiest day: Tuesday')).toBeInTheDocument()
    expect(screen.getByText('820', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('Peak hours: 10:00 and 15:00, each')).toBeInTheDocument()
    expect(screen.getByText('300', { selector: '.rolling-number__final' })).toBeInTheDocument()
  })

  it('covers working hours, weekends and the night shift', () => {
    const { container } = render(<RushHourCard wrapped={wrappedFixture} tone="bright" />)

    expect(screen.getByText('Every hour from 09:00 to 18:00')).toBeInTheDocument()
    expect(screen.getByText('150+')).toBeInTheDocument()
    expect(screen.getByText('40 · 31')).toBeInTheDocument()
    expect(screen.getByText('Through the night it keeps going: 5–20 runs an hour.')).toBeInTheDocument()
    expect(container.querySelector('.rush-hour-card__clock').style.getPropertyValue('--clock-angle')).toBe('300deg')
  })
})
