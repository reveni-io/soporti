import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewSteps from './ReviewSteps.jsx'

const REVIEW = { status: 'running', step: 'finding' }

describe('ReviewSteps', () => {
  it('lists the five steps in order and marks the one running as the current step', () => {
    render(<ReviewSteps review={REVIEW} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps.map(step => step.textContent)).toEqual([
      'Getting the code',
      'Reading the pull request',
      '3Looking for problems',
      '4Checking the findings',
      '5Posting',
    ])
    expect(steps[2]).toHaveAttribute('aria-current', 'step')
    expect(steps.filter(step => step.hasAttribute('aria-current'))).toHaveLength(1)
  })

  it('marks the step where a review that ended early stopped', () => {
    render(<ReviewSteps review={{ status: 'cancelled', step: 'reading' }} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps[1]).toHaveAttribute('aria-current', 'step')
    expect(steps[1]).toHaveTextContent('2Reading the pull request')
  })

  it('marks no current step once the review finished', () => {
    render(<ReviewSteps review={{ status: 'done', step: 'posting' }} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps.some(step => step.hasAttribute('aria-current'))).toBe(false)
    expect(steps.map(step => step.textContent)).toEqual([
      'Getting the code',
      'Reading the pull request',
      'Looking for problems',
      'Checking the findings',
      'Posting',
    ])
  })
})
