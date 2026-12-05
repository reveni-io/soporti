import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ChannelsCard from './ChannelsCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

describe('ChannelsCard', () => {
  it('ranks every channel by its successful runs, leading with the busiest', () => {
    render(<ChannelsCard wrapped={wrappedFixture} tone="cream" />)

    const rows = within(screen.getByRole('list', { name: 'Successful runs by channel' })).getAllByRole('listitem')
    expect(rows).toHaveLength(5)
    expect(within(rows[0]).getByText('Web chat')).toBeInTheDocument()
    expect(within(rows[0]).getByText('2,100', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(within(rows[2]).getByText('MCP')).toBeInTheDocument()
    expect(screen.getByText('Successful runs by channel. Web chat came first.')).toBeInTheDocument()
  })

  it('compares the fastest job with the slowest one', () => {
    render(<ChannelsCard wrapped={wrappedFixture} tone="cream" />)

    expect(screen.getByText('21.5', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(screen.getByText('≈4 min')).toBeInTheDocument()
    expect(screen.getByText('to generate a video')).toBeInTheDocument()
  })
})
