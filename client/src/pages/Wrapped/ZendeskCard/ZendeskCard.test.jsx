import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ZendeskCard from './ZendeskCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('ZendeskCard', () => {
  it('counts the internal notes and makes clear a person decides what is sent', () => {
    render(<ZendeskCard wrapped={wrappedFixture} tone="mint" />)

    expect(screen.getByText('900', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'internal notes left in Zendesk.' })).toBeInTheDocument()
    expect(screen.getByText(/A person always decides what reaches the customer\./)).toBeInTheDocument()
  })

  it('backs it with the ticket reads, the share from schedules and the peak week', () => {
    render(<ZendeskCard wrapped={wrappedFixture} tone="mint" />)

    expect(screen.getByText('2,400', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('70', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('140', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('in the peak week (5 May)')).toBeInTheDocument()
  })
})
