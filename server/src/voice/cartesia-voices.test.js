import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { downloadCartesiaPreview, findCartesiaVoice, listCartesiaVoices } from './cartesia-voices.js'

const API_KEY = 'sk_car_TestKey1234567890abcd'
const PREVIEW_URL = 'https://files.cartesia.ai/previews/voice-clara.wav'
const fetchMock = vi.fn()

function jsonResponse(body) {
  return { ok: true, status: 200, json: async () => body }
}

function audioResponse(bytes, { contentType = 'audio/wav', length = bytes.length } = {}) {
  const headers = new Headers({ 'content-type': contentType, 'content-length': String(length) })

  return { ok: true, status: 200, headers, arrayBuffer: async () => Uint8Array.from(bytes).buffer }
}

function redirectResponse(location) {
  return { ok: false, status: 302, headers: new Headers({ location }) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('listCartesiaVoices', () => {
  it('asks Cartesia for a page of voices matching the search and language', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          { id: 'voice-clara', name: 'Clara', description: 'Calm and clear', language: 'en', is_owner: false },
          { id: 'voice-mateo', name: 'Mateo', language: 'es' },
        ],
        has_more: true,
        next_page: 'voice-mateo',
      })
    )

    const page = await listCartesiaVoices({ apiKey: API_KEY, query: 'calm', language: 'es', cursor: 'voice-iris' })

    expect(page).toEqual({
      voices: [
        { id: 'voice-clara', name: 'Clara', description: 'Calm and clear', language: 'en' },
        { id: 'voice-mateo', name: 'Mateo', description: '', language: 'es' },
      ],
      nextCursor: 'voice-mateo',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.cartesia.ai/voices?limit=20&q=calm&language=es&starting_after=voice-iris')
    expect(options.headers.Authorization).toBe(`Bearer ${API_KEY}`)
  })

  it('asks for the first page with no filters and says when there are no more', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [], has_more: false, next_page: null }))

    const page = await listCartesiaVoices({ apiKey: API_KEY, query: '', language: '', cursor: '' })

    expect(page).toEqual({ voices: [], nextCursor: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.cartesia.ai/voices?limit=20')
  })
})

describe('findCartesiaVoice', () => {
  it('returns the voice with the address of its recorded sample', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: 'voice-clara',
        name: 'Clara',
        description: 'Calm',
        language: 'en',
        preview_file_url: PREVIEW_URL,
      })
    )

    const voice = await findCartesiaVoice({ apiKey: API_KEY, voiceId: 'voice-clara' })

    expect(voice).toEqual({
      id: 'voice-clara',
      name: 'Clara',
      description: 'Calm',
      language: 'en',
      previewUrl: PREVIEW_URL,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.cartesia.ai/voices/voice-clara?expand[]=preview_file_url')
  })

  it('returns a voice without a sample when Cartesia has none', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'voice-x', name: 'X', language: null, preview_file_url: null }))

    expect(await findCartesiaVoice({ apiKey: API_KEY, voiceId: 'voice-x' })).toMatchObject({ previewUrl: null })
  })

  it('returns null for a voice Cartesia no longer has', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, text: async () => '{"title":"Not found"}' })

    expect(await findCartesiaVoice({ apiKey: API_KEY, voiceId: 'voice-gone' })).toBeNull()
  })

  it('reports any other failure', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => '' })

    await expect(findCartesiaVoice({ apiKey: API_KEY, voiceId: 'voice-clara' })).rejects.toThrow(
      'Cartesia rejected the API key'
    )
  })
})

describe('downloadCartesiaPreview', () => {
  it('downloads a sample from Cartesia with the key and keeps its audio type', async () => {
    fetchMock.mockResolvedValue(audioResponse([1, 2, 3], { contentType: 'audio/mpeg' }))

    const preview = await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })

    expect(preview.contentType).toBe('audio/mpeg')
    expect([...preview.audio]).toEqual([1, 2, 3])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(String(url)).toBe(PREVIEW_URL)
    expect(options.headers.Authorization).toBe(`Bearer ${API_KEY}`)
    expect(options.redirect).toBe('manual')
  })

  it('follows a redirect without sending the key along', async () => {
    fetchMock
      .mockResolvedValueOnce(redirectResponse('https://storage.example.com/signed/clara.wav'))
      .mockResolvedValueOnce(audioResponse([9]))

    const preview = await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })

    expect([...preview.audio]).toEqual([9])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, options] = fetchMock.mock.calls[1]
    expect(String(url)).toBe('https://storage.example.com/signed/clara.wav')
    expect(options.headers).toBeUndefined()
    expect(JSON.stringify(fetchMock.mock.calls[1])).not.toContain(API_KEY)
  })

  it('does not follow a redirect to plain http', async () => {
    fetchMock.mockResolvedValueOnce(redirectResponse('http://storage.example.com/clara.wav'))

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never downloads, nor sends the key to, an address outside Cartesia', async () => {
    const outside = [
      'https://evil.example.com/clara.wav',
      'https://cartesia.ai.evil.example.com/clara.wav',
      'https://notcartesia.ai/clara.wav',
      'http://files.cartesia.ai/clara.wav',
      'not a url',
      null,
    ]

    for (const previewUrl of outside) {
      expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl }), String(previewUrl)).toBeNull()
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('accepts the bare Cartesia domain', async () => {
    fetchMock.mockResolvedValue(audioResponse([1]))

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: 'https://cartesia.ai/a.wav' })).not.toBeNull()
  })

  it('ignores a response that is not audio', async () => {
    fetchMock.mockResolvedValue(audioResponse([1], { contentType: 'text/html' }))

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })).toBeNull()
  })

  it('ignores a failed download', async () => {
    fetchMock.mockResolvedValue({ ...audioResponse([1]), ok: false, status: 403 })

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })).toBeNull()
  })

  it('ignores a sample that announces itself larger than any voice sample', async () => {
    fetchMock.mockResolvedValue(audioResponse([1], { length: 6 * 1024 * 1024 }))

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })).toBeNull()
  })

  it('ignores a sample that turns out larger than any voice sample', async () => {
    const response = audioResponse([1], { length: 1 })
    response.arrayBuffer = async () => new ArrayBuffer(6 * 1024 * 1024)
    fetchMock.mockResolvedValue(response)

    expect(await downloadCartesiaPreview({ apiKey: API_KEY, previewUrl: PREVIEW_URL })).toBeNull()
  })
})
