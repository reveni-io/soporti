import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import VoiceAvatar from './VoiceAvatar.jsx'

const createAvatarScene = vi.fn()
vi.mock('./avatar-scene.js', () => ({ createAvatarScene }))

const PROPS = {
  token: 'token',
  onLogout: vi.fn(),
  version: 'abc',
  readSpeech: () => ({ level: 0, low: 0, mid: 0, high: 0 }),
  isThinking: false,
}

beforeEach(() => {
  createAvatarScene.mockReset()
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1)
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VoiceAvatar', () => {
  it('fades the avatar in once it is ready', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['glTF']) })
    createAvatarScene.mockResolvedValue({ update: vi.fn(), render: vi.fn(), resize: vi.fn(), dispose: vi.fn() })
    const onUnavailable = vi.fn()

    const { container } = render(<VoiceAvatar {...PROPS} onUnavailable={onUnavailable} />)

    expect(screen.getByRole('img', { name: "Soporti's avatar" })).toBeInTheDocument()
    await waitFor(() => expect(container.firstChild).toHaveClass('voice-avatar--ready'))
    expect(onUnavailable).not.toHaveBeenCalled()
  })

  it('tells voice mode when the avatar cannot be shown', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['glTF']) })
    createAvatarScene.mockRejectedValue(new Error('WebGL is not supported'))
    const onUnavailable = vi.fn()

    render(<VoiceAvatar {...PROPS} onUnavailable={onUnavailable} />)

    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1))
  })
})
