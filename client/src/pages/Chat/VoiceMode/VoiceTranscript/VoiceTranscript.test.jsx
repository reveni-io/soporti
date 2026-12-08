import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VoiceTranscript from './VoiceTranscript.jsx'

const MESSAGES = [
  { role: 'user', content: 'How are shipments today?' },
  { role: 'assistant', parts: [{ type: 'text', content: 'All good, no open incidents.' }] },
  { role: 'user', content: 'Is checkout down?' },
  { role: 'assistant', parts: [{ type: 'text', content: 'No, it is up.' }] },
]

beforeEach(() => {
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1)
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VoiceTranscript', () => {
  it('invites a question before anything has been said', () => {
    render(<VoiceTranscript messages={[]} voice={{ phase: 'idle' }} name="Soporti" onClose={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeInTheDocument()
    expect(screen.getByText(/Ask anything out loud/)).toBeInTheDocument()
    expect(screen.queryByText('Live')).not.toBeInTheDocument()
  })

  it('lists who said what and highlights the latest answer while it is spoken', () => {
    const { container } = render(
      <VoiceTranscript messages={MESSAGES} voice={{ phase: 'speaking' }} name="Ticket triager" onClose={vi.fn()} />
    )

    const entries = screen.getAllByRole('listitem')
    expect(entries).toHaveLength(4)
    expect(entries[0]).toHaveTextContent('YouHow are shipments today?')
    expect(entries[1]).toHaveTextContent('Ticket triagerAll good, no open incidents.')
    expect(entries[3]).toHaveClass('voice-transcript__entry--latest')
    expect(entries[1]).not.toHaveClass('voice-transcript__entry--latest')
    expect(container.querySelector('.voice-transcript__caret')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
  })

  it('shows what is pending without highlighting it as an answer', () => {
    render(
      <VoiceTranscript
        messages={MESSAGES.slice(0, 3)}
        voice={{ phase: 'thinking', activity: 'Searching logs' }}
        name="Soporti"
        onClose={vi.fn()}
      />
    )

    const pending = screen.getAllByRole('listitem').at(-1)
    expect(pending).toHaveTextContent('SoportiSearching logs')
    expect(pending).toHaveClass('voice-transcript__entry--pending')
    expect(pending).not.toHaveClass('voice-transcript__entry--latest')
  })

  it('shows an error under the conversation', () => {
    render(
      <VoiceTranscript
        messages={[]}
        voice={{ phase: 'listening', error: 'No microphone' }}
        name="S"
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('No microphone')).toHaveClass('alert--error')
  })

  it('closes voice mode from its close button', async () => {
    const onClose = vi.fn()
    render(<VoiceTranscript messages={[]} voice={{ phase: 'listening' }} name="Soporti" onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Close voice mode' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
