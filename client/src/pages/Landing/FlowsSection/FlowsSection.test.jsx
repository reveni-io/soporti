import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import FlowsSection from './FlowsSection.jsx'

describe('FlowsSection', () => {
  it('presents flows drawn with blocks, with a person saying yes and every run in view', () => {
    const { container } = render(<FlowsSection />)

    expect(container.querySelector('section')).toHaveAttribute('id', 'flows')
    expect(
      screen.getByRole('heading', { level: 2, name: 'Draw the steps, and it follows them every time.' })
    ).toBeInTheDocument()
    expect(screen.getByText('Blocks you draw')).toBeInTheDocument()
    expect(screen.getByText('A person says yes')).toBeInTheDocument()
    expect(screen.getByText('Every run, step by step')).toBeInTheDocument()
  })

  it('shows a flow that tells the team about urgent tickets, waiting for a yes', () => {
    const { container } = render(<FlowsSection />)

    expect(container.querySelectorAll('.lp-flows__block')).toHaveLength(4)
    expect(screen.getByText('Tell the team')).toBeInTheDocument()
    expect(screen.getByText('Waiting for you: “Send this reply?” Yes or No')).toBeInTheDocument()
  })
})
