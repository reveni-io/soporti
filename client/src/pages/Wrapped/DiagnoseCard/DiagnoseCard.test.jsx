import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import DiagnoseCard from './DiagnoseCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('DiagnoseCard', () => {
  it('counts the diagnosed tickets with their speed', () => {
    render(<DiagnoseCard wrapped={wrappedFixture} tone="night" />)

    expect(screen.getByText('120', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('diagnosed before anyone had to ask. About 1.5 every working day.')).toBeInTheDocument()
    expect(screen.getByText('48', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('2.5', { selector: '.rolling-number__final' })).toBeInTheDocument()
  })

  it('charts every month, marks the partial ones and names the record month', () => {
    render(<DiagnoseCard wrapped={wrappedFixture} tone="night" />)

    const months = within(screen.getByRole('list', { name: 'Tickets diagnosed per month' })).getAllByRole('listitem')
    expect(months.map(month => month.textContent)).toEqual(['30Mar', '41Apr', '27May', '22Jun'])
    expect(months[3]).toHaveClass('diagnose-card__month--partial')
    expect(months[1]).not.toHaveClass('diagnose-card__month--partial')
    expect(months[1].querySelector('.diagnose-card__bar').style.getPropertyValue('--column-share')).toBe('1')
    expect(screen.getByText(/April was the record\./)).toBeInTheDocument()
  })
})
