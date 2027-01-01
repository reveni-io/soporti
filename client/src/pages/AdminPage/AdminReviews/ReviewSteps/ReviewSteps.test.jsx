import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ReviewSteps from './ReviewSteps.jsx'

function spokenText(element) {
  return [...element.childNodes]
    .filter(node => node.nodeType === Node.TEXT_NODE || node.getAttribute('aria-hidden') !== 'true')
    .map(node => node.textContent)
    .join('')
}

describe('ReviewSteps', () => {
  it('lists the five steps in order and marks the one running as the current step', () => {
    render(<ReviewSteps review={{ status: 'running', startedAt: '2027-01-01T11:54:00Z', step: 'finding' }} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps.map(spokenText)).toEqual([
      'Getting the code',
      'Reading the pull request',
      'Looking for problems',
      'Checking the findings',
      'Posting',
    ])
    expect(within(steps[2]).getByText('3')).toBeInTheDocument()
    expect(within(steps[4]).getByText('5')).toBeInTheDocument()
    expect(steps[2]).toHaveAttribute('aria-current', 'step')
    expect(steps.filter(step => step.hasAttribute('aria-current'))).toHaveLength(1)
  })

  it('marks the step where a review that ended early stopped', () => {
    render(<ReviewSteps review={{ status: 'cancelled', startedAt: '2027-01-01T11:54:00Z', step: 'reading' }} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps[1]).toHaveAttribute('aria-current', 'step')
    expect(spokenText(steps[1])).toBe('Reading the pull request')
    expect(within(steps[1]).getByText('2')).toBeInTheDocument()
  })

  it('marks no current step once the review finished', () => {
    render(<ReviewSteps review={{ status: 'done', startedAt: '2027-01-01T11:54:00Z', step: 'posting' }} />)

    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')

    expect(steps.some(step => step.hasAttribute('aria-current'))).toBe(false)
    expect(steps.map(spokenText)).toEqual([
      'Getting the code',
      'Reading the pull request',
      'Looking for problems',
      'Checking the findings',
      'Posting',
    ])
  })
})
