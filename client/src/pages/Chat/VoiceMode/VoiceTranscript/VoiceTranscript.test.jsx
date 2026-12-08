import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VoiceTranscript from './VoiceTranscript.jsx'

const renderedMessages = []

vi.mock('../../../../common/Message/Message.jsx', () => ({
  default: function MessageStub(props) {
    renderedMessages.push(props)
    return <div data-testid="message">{props.message.content ?? props.message.parts[0].content}</div>
  },
}))

const MESSAGES = [
  { role: 'user', content: 'Is checkout down?' },
  { role: 'assistant', parts: [{ type: 'text', content: '**No**, it is up.' }] },
]

beforeEach(() => {
  renderedMessages.length = 0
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
    render(<VoiceTranscript messages={[]} isLoading={false} voice={{ phase: 'idle' }} onClose={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeInTheDocument()
    expect(screen.getByText(/Ask anything out loud/)).toBeInTheDocument()
    expect(screen.queryByText('Live')).not.toBeInTheDocument()
  })

  it('renders the conversation exactly like the chat, streaming the answer being written', () => {
    const onOpenArtifact = vi.fn()
    const onLogout = vi.fn()

    render(
      <VoiceTranscript
        messages={MESSAGES}
        isLoading
        voice={{ phase: 'speaking' }}
        token="tok"
        onLogout={onLogout}
        onOpenArtifact={onOpenArtifact}
        onClose={vi.fn()}
      />
    )

    expect(screen.getAllByTestId('message').map(element => element.textContent)).toEqual([
      'Is checkout down?',
      '**No**, it is up.',
    ])
    expect(renderedMessages).toHaveLength(2)
    expect(renderedMessages[0]).toMatchObject({ message: MESSAGES[0], isStreaming: false, token: 'tok' })
    expect(renderedMessages[1]).toMatchObject({ message: MESSAGES[1], isStreaming: true, onOpenArtifact, onLogout })
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.queryByText(/Ask anything out loud/)).not.toBeInTheDocument()
  })

  it('shows the person is being heard as their next message', () => {
    render(
      <VoiceTranscript
        messages={MESSAGES}
        isLoading={false}
        voice={{ phase: 'listening', isHearingSpeech: true }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('Listening')).toHaveClass('message__bubble--user')
  })

  it('shows an error under the conversation', () => {
    render(
      <VoiceTranscript
        messages={[]}
        isLoading={false}
        voice={{ phase: 'listening', error: 'No microphone' }}
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('No microphone')).toHaveClass('alert--error')
    expect(screen.queryByText(/Ask anything out loud/)).not.toBeInTheDocument()
  })

  it('closes voice mode from its close button', async () => {
    const onClose = vi.fn()
    render(<VoiceTranscript messages={[]} isLoading={false} voice={{ phase: 'listening' }} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Close voice mode' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
