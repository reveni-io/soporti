import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PhaseStepper from './PhaseStepper.jsx'

function currentStep() {
  return screen.getAllByRole('listitem').find(item => item.getAttribute('aria-current') === 'step')
}

describe('PhaseStepper', () => {
  it('lists every step of the generation', () => {
    render(<PhaseStepper phase="composing" />)

    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Preparing', 'Composing', 'Ready'])
  })

  it.each([
    ['preparing', 'Preparing'],
    ['composing', 'Composing'],
    [null, 'Preparing'],
  ])('marks the current step for the %s phase', (phase, label) => {
    render(<PhaseStepper phase={phase} />)

    expect(currentStep()).toHaveTextContent(label)
  })

  it('starts with the voice for a video with a voiceover', () => {
    render(<PhaseStepper phase="voice" hasVoice />)

    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Voice and music',
      'Preparing',
      'Composing',
      'Ready',
    ])
    expect(currentStep()).toHaveTextContent('Voice and music')
  })

  it('marks the voice as done once the project is being prepared', () => {
    render(<PhaseStepper phase="preparing" hasVoice />)

    expect(screen.getByText('Voice and music')).toHaveClass('phase-stepper__step--done')
    expect(currentStep()).toHaveTextContent('Preparing')
  })

  it('marks the steps already done', () => {
    render(<PhaseStepper phase="composing" />)

    expect(screen.getByText('Preparing')).toHaveClass('phase-stepper__step--done')
    expect(screen.getByText('Composing')).toHaveClass('phase-stepper__step--current')
    expect(screen.getByText('Ready')).toHaveClass('phase-stepper__step--pending')
  })
})
