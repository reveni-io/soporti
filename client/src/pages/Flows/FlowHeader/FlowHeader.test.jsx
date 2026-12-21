import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FlowHeader from './FlowHeader.jsx'

describe('FlowHeader', () => {
  it('links back to the flows and to the editor and the runs of this flow', () => {
    render(
      <MemoryRouter>
        <FlowHeader flowId={3} current="runs">
          <h1>Triage</h1>
        </FlowHeader>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to flows' })).toHaveAttribute('href', '/flows')
    expect(screen.getByRole('link', { name: 'Editor' })).toHaveAttribute('href', '/flows/3')
    expect(screen.getByRole('link', { name: 'Editor' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Runs' })).toHaveAttribute('aria-current', 'page')
  })
})
