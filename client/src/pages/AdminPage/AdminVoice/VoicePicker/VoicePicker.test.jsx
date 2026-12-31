import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VoicePicker from './VoicePicker.jsx'

const VOICES_URL = '/api/admin/config/voice/voices'
const CLARA = { id: 'voice-clara', name: 'Clara', description: 'Calm and clear', language: 'en' }
const MATEO = { id: 'voice-mateo', name: 'Mateo', description: '', language: 'es' }
const IRIS = { id: 'voice-iris', name: 'Iris', description: 'Bright', language: 'xx-invalid-code' }

function okResponse(body) {
  return { ok: true, status: 200, json: async () => body, blob: async () => new Blob(['wav']) }
}

function failure(status, error) {
  return { ok: false, status, json: async () => ({ error }) }
}

function voicePages(pages) {
  return vi.fn(async url => {
    if (url.includes('/preview')) return okResponse({})
    const cursor = new URL(url, 'http://localhost').searchParams.get('cursor') ?? ''
    return okResponse(pages[cursor])
  })
}

function voiceRequests() {
  return global.fetch.mock.calls.filter(([url]) => url.startsWith(VOICES_URL) && !url.includes('/preview'))
}

beforeEach(() => {
  vi.restoreAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:voice')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})

afterEach(() => {
  delete URL.createObjectURL
  delete URL.revokeObjectURL
})

describe('VoicePicker', () => {
  it('searches the voices by name or description', async () => {
    global.fetch = voicePages({ '': { voices: [CLARA, MATEO], nextCursor: null } })

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)
    await screen.findByText('Clara')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Find a voice' }), 'calm')

    await waitFor(() => expect(voiceRequests()).toHaveLength(2))
    expect(voiceRequests().map(([url]) => url)).toEqual([
      `${VOICES_URL}?provider=cartesia`,
      `${VOICES_URL}?provider=cartesia&q=calm`,
    ])
    expect(screen.getByText('English. Calm and clear')).toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Mateo' })).getByText('Spanish')).toBeInTheDocument()
  })

  it('says so when no voice matches', async () => {
    global.fetch = voicePages({ '': { voices: [], nextCursor: null } })

    render(<VoicePicker token="tok" provider="openai" chosenId="ash" onUse={vi.fn()} />)

    expect(await screen.findByRole('status')).toHaveTextContent('No voice matches. Try another word or language.')
  })

  it('shows the language name of each voice, or its code when the browser does not know it', async () => {
    global.fetch = voicePages({ '': { voices: [IRIS], nextCursor: null } })

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)

    expect(await screen.findByText('xx-invalid-code. Bright')).toBeInTheDocument()
  })

  it('loads the next page of voices below the first', async () => {
    global.fetch = voicePages({
      '': { voices: [CLARA], nextCursor: 'voice-clara' },
      'voice-clara': { voices: [MATEO], nextCursor: null },
    })

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show more voices' }))

    expect(await screen.findByText('Mateo')).toBeInTheDocument()
    expect(screen.getByText('Clara')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more voices' })).not.toBeInTheDocument()
    expect(voiceRequests()).toHaveLength(2)
    expect(voiceRequests()[1][0]).toBe(`${VOICES_URL}?provider=cartesia&cursor=voice-clara`)
  })

  it('shows why the next page could not load', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ voices: [CLARA], nextCursor: 'voice-clara' }))
      .mockResolvedValueOnce(failure(502, 'Cartesia is already handling as many requests as its plan allows.'))

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show more voices' }))

    expect(await screen.findByText(/as many requests as its plan allows/)).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Clara' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show more voices' })).toBeEnabled()
  })

  it('shows why the voices could not be listed', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue(failure(502, 'Cartesia rejected the API key: replace it in /admin → Voice.'))

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)

    expect(await screen.findByText('Cartesia rejected the API key: replace it in /admin → Voice.')).toBeInTheDocument()
  })

  it('logs out when the session expired', async () => {
    const onLogout = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(failure(401, 'Unauthorized'))

    render(<VoicePicker token="tok" provider="openai" chosenId="ash" onUse={vi.fn()} onLogout={onLogout} />)

    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1))
  })

  it('plays a voice and stops it on a second press', async () => {
    global.fetch = voicePages({ '': { voices: [CLARA], nextCursor: null } })

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Listen to Clara' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Stop Clara' }))

    expect(screen.getByRole('button', { name: 'Listen to Clara' })).toBeInTheDocument()
    const previews = global.fetch.mock.calls.filter(([url]) => url.includes('/preview'))
    expect(previews).toHaveLength(1)
    expect(previews[0][0]).toBe(`${VOICES_URL}/voice-clara/preview?provider=cartesia`)
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:voice')
  })

  it('shows why a voice could not be played', async () => {
    global.fetch = vi.fn(async url => {
      if (url.includes('/preview')) return failure(502, 'Cartesia has run out of credits.')
      return okResponse({ voices: [CLARA], nextCursor: null })
    })

    render(<VoicePicker token="tok" provider="cartesia" chosenId={null} filterByLanguage onUse={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Listen to Clara' }))

    expect(await screen.findByText('Cartesia has run out of credits.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listen to Clara' })).toBeInTheDocument()
  })

  it('uses a voice and shows why it could not be saved', async () => {
    global.fetch = voicePages({ '': { voices: [CLARA, MATEO], nextCursor: null } })
    const onUse = vi.fn().mockRejectedValue(new Error('Cartesia has no voice with that ID.'))

    render(<VoicePicker token="tok" provider="cartesia" chosenId="voice-clara" filterByLanguage onUse={onUse} />)
    const mateo = await screen.findByRole('listitem', { name: 'Mateo' })
    await userEvent.click(within(mateo).getByRole('button', { name: 'Use' }))

    expect(await screen.findByText('Cartesia has no voice with that ID.')).toBeInTheDocument()
    expect(onUse).toHaveBeenCalledTimes(1)
    expect(onUse).toHaveBeenCalledWith(MATEO)
    await userEvent.click(screen.getByRole('button', { name: 'In use' }))
    expect(onUse).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'In use' })).toHaveAttribute('aria-pressed', 'true')
  })
})
