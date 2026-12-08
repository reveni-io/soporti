import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import VoiceOrb from './VoiceOrb.jsx'

describe('VoiceOrb', () => {
  it('draws the particle cloud on a canvas that reflects the phase of the conversation', () => {
    const { container } = render(<VoiceOrb phase="thinking" isThinking readLevel={() => 0} />)

    expect(container.firstChild).toHaveClass('voice-orb', 'voice-orb--thinking')
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('canvas.voice-orb__canvas')).toBeInTheDocument()
  })
})
