import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VoiceMode from './VoiceMode.jsx'

const createAvatarScene = vi.fn()
vi.mock('./VoiceAvatar/avatar-scene.js', () => ({ createAvatarScene }))

function voiceSession(overrides = {}) {
  return {
    phase: 'listening',
    error: null,
    userCaption: '',
    assistantCaption: '',
    activity: null,
    isMuted: false,
    isHearingSpeech: false,
    start: vi.fn(),
    interrupt: vi.fn(),
    toggleMute: vi.fn(),
    readSpeech: () => ({ level: 0, low: 0, mid: 0, high: 0 }),
    readActivity: () => 0,
    ...overrides,
  }
}

beforeEach(() => {
  createAvatarScene.mockReset()
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1)
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  global.fetch = vi.fn()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VoiceMode', () => {
  it('invites a question while listening and shows the particle cloud when there is no avatar', () => {
    const { container } = render(
      <VoiceMode messages={[]} voice={voiceSession()} avatarVersion={null} token="token" onClose={vi.fn()} />
    )

    expect(screen.getByRole('dialog', { name: 'Voice mode' })).toBeInTheDocument()
    expect(screen.getByText('Listening')).toBeInTheDocument()
    expect(screen.getByText(/Ask anything out loud/)).toBeInTheDocument()
    expect(container.querySelector('.voice-orb--listening')).toBeInTheDocument()
    expect(container.querySelector('.voice-mode__stage .voice-orb')).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('encourages the person while it hears them', () => {
    render(<VoiceMode messages={[]} voice={voiceSession({ isHearingSpeech: true })} token="token" onClose={vi.fn()} />)

    expect(screen.getByText('Go on, I am listening')).toBeInTheDocument()
  })

  it('names the tool it is waiting for while it thinks', () => {
    render(
      <VoiceMode
        messages={[]}
        voice={voiceSession({ phase: 'thinking', activity: 'Searching code' })}
        token="token"
        onClose={vi.fn()}
      />
    )

    expect(screen.getByText('Searching code', { selector: '.voice-mode__status' })).toHaveClass(
      'voice-mode__status--busy'
    )
    expect(within(screen.getByRole('region', { name: 'Transcript' })).getByText('Searching code')).toBeInTheDocument()
  })

  it('keeps a live transcript of the conversation beside the call, with any error', () => {
    const messages = [
      { role: 'user', content: 'Is checkout down?' },
      { role: 'assistant', parts: [{ type: 'text', content: '**No**, it is up.' }] },
    ]
    render(
      <VoiceMode
        voice={voiceSession({ phase: 'speaking', error: 'Failed to read the answer aloud' })}
        messages={messages}
        token="token"
        onClose={vi.fn()}
      />
    )

    const transcript = within(screen.getByRole('region', { name: 'Transcript' }))
    expect(transcript.getByText('Is checkout down?')).toBeInTheDocument()
    expect(transcript.getByText('No, it is up.')).toHaveClass('voice-transcript__text')
    expect(transcript.getByText('Failed to read the answer aloud')).toHaveClass('alert--error')
    expect(screen.queryByText(/Ask anything out loud/)).not.toBeInTheDocument()
  })

  it('starts the conversation from the main button when idle', async () => {
    const voice = voiceSession({ phase: 'idle' })
    render(<VoiceMode messages={[]} voice={voice} token="token" onClose={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Mute the microphone' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Start talking' }))

    expect(voice.start).toHaveBeenCalledTimes(1)
  })

  it('interrupts the answer from the main button', async () => {
    const voice = voiceSession({ phase: 'speaking' })
    render(<VoiceMode messages={[]} voice={voice} token="token" onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Interrupt' }))

    expect(voice.interrupt).toHaveBeenCalledTimes(1)
  })

  it('mutes and unmutes the microphone', async () => {
    const voice = voiceSession({ phase: 'paused', isMuted: true })
    render(<VoiceMode messages={[]} voice={voice} token="token" onClose={vi.fn()} />)

    const toggle = screen.getByRole('button', { name: 'Unmute the microphone' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Microphone muted')).toBeInTheDocument()
    await userEvent.click(toggle)

    expect(voice.toggleMute).toHaveBeenCalledTimes(1)
  })

  it('ends from the end button, the close button and Escape', async () => {
    const onClose = vi.fn()
    render(<VoiceMode messages={[]} voice={voiceSession()} token="token" onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'End voice mode' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close voice mode' }))
    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('shows the uploaded avatar instead of the orb', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['glTF']) })
    createAvatarScene.mockResolvedValue({ update: vi.fn(), render: vi.fn(), resize: vi.fn(), dispose: vi.fn() })
    const { container } = render(
      <VoiceMode messages={[]} voice={voiceSession()} avatarVersion="abc" token="token" onClose={vi.fn()} />
    )

    await waitFor(() => expect(container.querySelector('.voice-avatar--ready')).toBeInTheDocument())
    expect(screen.getByRole('img', { name: "Soporti's avatar" })).toBeInTheDocument()
    expect(container.querySelector('.voice-orb')).not.toBeInTheDocument()
  })

  it('falls back to the orb when the avatar cannot be shown', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Failed to load the avatar.' }) })
    const { container } = render(
      <VoiceMode messages={[]} voice={voiceSession()} avatarVersion="abc" token="token" onClose={vi.fn()} />
    )

    await waitFor(() => expect(container.querySelector('.voice-orb')).toBeInTheDocument())
    expect(screen.queryByRole('img', { name: "Soporti's avatar" })).not.toBeInTheDocument()
  })

  it('names the bot it is talking to', () => {
    render(<VoiceMode messages={[]} voice={voiceSession()} title="Ticket triager" token="token" onClose={vi.fn()} />)

    expect(screen.getByText('Ticket triager')).toBeInTheDocument()
  })
})
