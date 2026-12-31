import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import VideoSteps from './VideoSteps.jsx'

function step(name) {
  return screen.getByText(name).closest('li')
}

describe('VideoSteps', () => {
  it('marks the brief as the current step and the others as next', () => {
    render(<VideoSteps current="brief" />)

    expect(screen.getByRole('navigation', { name: 'Steps' })).toBeInTheDocument()
    expect(step('Brief')).toHaveAttribute('aria-current', 'step')
    expect(step('Storyboard')).not.toHaveAttribute('aria-current')
    expect(step('Storyboard')).toHaveTextContent('2')
    expect(step('Video')).toHaveTextContent('3')
  })

  it('checks off the steps before the current one', () => {
    render(<VideoSteps current="video" />)

    expect(step('Video')).toHaveAttribute('aria-current', 'step')
    expect(step('Brief')).not.toHaveTextContent('1')
    expect(step('Brief').querySelector('[data-icon="check"]')).not.toBeNull()
    expect(step('Storyboard').querySelector('[data-icon="check"]')).not.toBeNull()
  })
})
