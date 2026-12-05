import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import HookCard from './HookCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

function finalValue(text) {
  return screen.getByText(text, { selector: '.rolling-number__final' })
}

describe('HookCard', () => {
  it('leads with the runs, the hours of agent work and the reliability', () => {
    render(<HookCard wrapped={wrappedFixture} tone="bright" />)

    expect(screen.getByRole('region', { name: 'The agent ran' })).toHaveClass('wrapped-card--bright')
    expect(finalValue('4,210')).toBeInTheDocument()
    expect(finalValue('61')).toBeInTheDocument()
    expect(screen.getByText('Across 30,120 requests to the model, for 18 different people.')).toBeInTheDocument()
    expect(screen.getByText('of agent work. Almost 2 working weeks.')).toBeInTheDocument()
    expect(finalValue('19')).toBeInTheDocument()
    expect(finalValue('1.2')).toBeInTheDocument()
    expect(screen.getByText('runs with an error')).toBeInTheDocument()
  })
})
