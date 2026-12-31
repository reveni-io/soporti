import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import VoiceSection from './VoiceSection.jsx'

describe('VoiceSection', () => {
  it('explains that Soporti can be asked out loud', () => {
    const { container } = render(<VoiceSection />)

    expect(container.querySelector('section')).toHaveAttribute('id', 'voice')
    expect(screen.getByRole('heading', { level: 2, name: 'Ask out loud, hear the answer.' })).toBeInTheDocument()
    expect(screen.getByText('Hands-free')).toBeInTheDocument()
    expect(screen.getByText('The same Soporti')).toBeInTheDocument()
    expect(screen.getByText('Your choice of voice')).toBeInTheDocument()
    expect(screen.getByText('A face, if you want one')).toBeInTheDocument()
  })

  it('shows a voice call beside its transcript with the question and the spoken answer', () => {
    const { container } = render(<VoiceSection />)

    expect(screen.getByText('Is checkout failing for any merchant right now?')).toHaveClass('lp-voice__question')
    expect(screen.getByText(/checkout is healthy/)).toHaveClass('lp-voice__answer')
    expect(container.querySelector('.voice-orb--speaking')).toBeInTheDocument()
    expect(screen.getByText('Speaking')).toBeInTheDocument()
    expect(screen.getByText('Transcript')).toBeInTheDocument()
  })
})
