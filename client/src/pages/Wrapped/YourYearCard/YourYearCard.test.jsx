import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import YourYearCard from './YourYearCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

function withYou(you) {
  return { ...wrappedFixture, you: { ...wrappedFixture.you, ...you } }
}

describe('YourYearCard', () => {
  it('shows the runs, rank and numbers of the person watching, privately', () => {
    render(<YourYearCard wrapped={wrappedFixture} tone="night" />)

    const card = screen.getByRole('region', { name: 'Your year' })
    expect(within(card).getByText('Only you can see this card')).toBeInTheDocument()
    expect(within(card).getByText('640', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(within(card).getByText('Top 6% of the 18 people who used it')).toBeInTheDocument()
    expect(within(card).getByText('1,500', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(within(card).getByText('900', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(within(card).getByText('70', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(within(card).getByText('runs via MCP')).toBeInTheDocument()
  })

  it('names the persona that matches how the person used it', () => {
    const { rerender } = render(<YourYearCard wrapped={wrappedFixture} tone="night" />)
    expect(screen.getByText('The Data Detective')).toBeInTheDocument()

    rerender(<YourYearCard wrapped={withYou({ persona: 'code' })} tone="night" />)
    expect(screen.getByText('The Code Whisperer')).toBeInTheDocument()

    rerender(<YourYearCard wrapped={withYou({ persona: 'tickets' })} tone="night" />)
    expect(screen.getByText('The Ticket Tamer')).toBeInTheDocument()

    rerender(<YourYearCard wrapped={withYou({ persona: 'explorer' })} tone="night" />)
    expect(screen.getByText('The Explorer')).toBeInTheDocument()
  })

  it('says one of the people instead of a low percentile, and skips the channel tile without runs there', () => {
    render(<YourYearCard wrapped={withYou({ topPercent: 72, topChannel: null })} tone="night" />)

    expect(screen.getByText('One of the 18 people who used it')).toBeInTheDocument()
    expect(screen.queryByText(/runs via/)).toBeNull()
  })

  it('invites someone without runs in the period to start', () => {
    render(<YourYearCard wrapped={withYou({ runs: 0, topPercent: null, topChannel: null })} tone="night" />)

    expect(screen.getByRole('heading', { name: 'Your year starts now.' })).toBeInTheDocument()
    expect(screen.getByText(/between 3 March and 27 June/)).toBeInTheDocument()
    expect(screen.queryByText('Only you can see this card')).toBeNull()
  })
})
