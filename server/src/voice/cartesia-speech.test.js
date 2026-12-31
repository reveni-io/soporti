import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getCartesiaApiKey = vi.fn()
const getCartesiaVoice = vi.fn()
const isCartesiaConfigured = vi.fn()
vi.mock('./settings.js', () => ({ getCartesiaApiKey, getCartesiaVoice, isCartesiaConfigured }))

const cartesia = await import('./cartesia-speech.js')

const API_KEY = 'sk_car_TestKey1234567890abcd'
const VOICE = { id: 'voice-clara', name: 'Clara', language: 'en' }
const fetchMock = vi.fn()
const encoder = new TextEncoder()

function sseBody(...pieces) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const piece of pieces) yield encoder.encode(piece)
    },
  }
}

function frame(event) {
  return `data: ${JSON.stringify(event)}\n\n`
}

function chunk(bytes) {
  return frame({
    type: 'chunk',
    done: false,
    status_code: 206,
    step_time: 12,
    data: Buffer.from(bytes).toString('base64'),
  })
}

const DONE = frame({ type: 'done', done: true, status_code: 206 })

function respondWith(...pieces) {
  fetchMock.mockResolvedValue({ ok: true, status: 200, body: sseBody(...pieces) })
}

function sentBody() {
  expect(fetchMock).toHaveBeenCalledTimes(1)

  return JSON.parse(fetchMock.mock.calls[0][1].body)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  getCartesiaApiKey.mockResolvedValue(API_KEY)
  getCartesiaVoice.mockResolvedValue(VOICE)
  isCartesiaConfigured.mockResolvedValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cartesia speech provider', () => {
  it('names itself and its model', () => {
    expect(cartesia.id).toBe('cartesia')
    expect(cartesia.label).toBe('Cartesia')
    expect(cartesia.model).toBe('sonic-3.6')
  })

  it('streams the audio as it arrives and reports how many characters it read', async () => {
    respondWith(chunk([1, 2, 3, 4]), chunk([5, 6]), DONE)
    const onAudio = vi.fn()

    const usage = await cartesia.speak({ text: 'The order is on its way.', onAudio })

    expect(onAudio).toHaveBeenCalledTimes(2)
    expect(onAudio.mock.calls.map(([audio]) => [...audio])).toEqual([
      [1, 2, 3, 4],
      [5, 6],
    ])
    expect(usage).toEqual({ details: { characters: 24 } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.cartesia.ai/tts/sse')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe(`Bearer ${API_KEY}`)
    expect(sentBody()).toEqual({
      model_id: 'sonic-3.6',
      transcript: 'The order is on its way.',
      voice: { id: 'voice-clara' },
      output_format: { container: 'raw', encoding: 'pcm_s16le', sample_rate: 24_000 },
      language: 'en',
    })
  })

  it('reads events split across network reads and marked with an event line', async () => {
    const audio = chunk([7, 8]).replace('data:', 'event: chunk\r\ndata:').replace('\n\n', '\r\n\r\n')
    respondWith(audio.slice(0, 10), audio.slice(10), DONE.slice(0, 5), DONE.slice(5))
    const onAudio = vi.fn()

    await cartesia.speak({ text: 'Hi', onAudio })

    expect(onAudio).toHaveBeenCalledTimes(1)
    expect([...onAudio.mock.calls[0][0]]).toEqual([7, 8])
  })

  it('accepts a done event that arrives without a closing blank line', async () => {
    respondWith(chunk([1, 2]), DONE.trim())

    await expect(cartesia.speak({ text: 'Hi', onAudio: vi.fn() })).resolves.toEqual({ details: { characters: 2 } })
  })

  it('speaks in the language it is asked for', async () => {
    respondWith(DONE)

    await cartesia.speak({ text: 'The order is on its way.', language: 'es', onAudio: vi.fn() })

    expect(sentBody().language).toBe('es')
  })

  it('works out the language from the text when none is given', async () => {
    respondWith(DONE)

    await cartesia.speak({ text: 'El pedido ya está en camino.', onAudio: vi.fn() })

    expect(sentBody().language).toBe('es')
  })

  it('uses the language of the voice when the text does not tell', async () => {
    getCartesiaVoice.mockResolvedValue({ id: 'voice-lea', name: 'Léa', language: 'fr' })
    respondWith(DONE)

    await cartesia.speak({ text: 'Version 2.4.1', onAudio: vi.fn() })

    expect(sentBody().language).toBe('fr')
  })

  it('leaves the language out when nothing tells it', async () => {
    getCartesiaVoice.mockResolvedValue({ id: 'voice-x', name: 'X', language: null })
    respondWith(DONE)

    await cartesia.speak({ text: 'Version 2.4.1', onAudio: vi.fn() })

    expect(sentBody()).not.toHaveProperty('language')
  })

  it('fails when the audio stops before Cartesia says it is done', async () => {
    respondWith(chunk([1, 2]))
    const onAudio = vi.fn()

    await expect(cartesia.speak({ text: 'Hi', onAudio })).rejects.toThrow(
      'Cartesia stopped before it finished reading the answer aloud.'
    )
    expect(onAudio).toHaveBeenCalledTimes(1)
    expect([...onAudio.mock.calls[0][0]]).toEqual([1, 2])
  })

  it('fails with the reason Cartesia gives in the middle of the audio', async () => {
    respondWith(
      chunk([1, 2]),
      'event: error\n' +
        frame({ type: 'error', done: true, status_code: 402, error_code: 'quota_exceeded', title: 'Quota exceeded' })
    )

    const failure = await cartesia.speak({ text: 'Hi', onAudio: vi.fn() }).catch(e => e)

    expect(failure.message).toContain('Cartesia has run out of credits')
    expect(failure.userMessage).toContain('run out of credits')
  })

  it('skips events it cannot read', async () => {
    respondWith('data: {not json\n\n', ': keep-alive\n\n', chunk([3, 4]), DONE)
    const onAudio = vi.fn()

    await cartesia.speak({ text: 'Hi', onAudio })

    expect(onAudio).toHaveBeenCalledTimes(1)
    expect([...onAudio.mock.calls[0][0]]).toEqual([3, 4])
  })

  it('cancels the request to Cartesia when the caller stops listening', async () => {
    fetchMock.mockImplementation((_url, { signal }) => {
      return new Promise((_resolve, reject) => {
        if (signal.aborted) return reject(signal.reason)
        signal.addEventListener('abort', () => reject(signal.reason))
      })
    })
    const controller = new AbortController()

    const speaking = cartesia.speak({ text: 'Hi', signal: controller.signal, onAudio: vi.fn() })
    controller.abort()

    await expect(speaking).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('reports that Cartesia took too long', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'))

    await expect(cartesia.speak({ text: 'Hi', onAudio: vi.fn() })).rejects.toThrow(
      'Cartesia took too long to read the answer aloud.'
    )
  })

  it('asks for the key in /admin before calling Cartesia without one', async () => {
    getCartesiaApiKey.mockResolvedValue(null)

    await expect(cartesia.speak({ text: 'Hi', onAudio: vi.fn() })).rejects.toThrow(
      'needs its API key: save it in /admin → Voice.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks for a voice in /admin before calling Cartesia without one', async () => {
    getCartesiaVoice.mockResolvedValue(null)

    await expect(cartesia.speak({ text: 'Hi', onAudio: vi.fn() })).rejects.toThrow(
      'needs a voice: choose one in /admin → Voice.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('is ready with a key and a voice, on any server', async () => {
    expect(await cartesia.speechReadiness()).toEqual({ configured: true, supported: true })
  })

  it('is not ready without a key or without a voice', async () => {
    isCartesiaConfigured.mockResolvedValue(false)
    expect(await cartesia.speechReadiness()).toEqual({ configured: false, supported: true })

    isCartesiaConfigured.mockResolvedValue(true)
    getCartesiaVoice.mockResolvedValue(null)
    expect(await cartesia.speechReadiness()).toEqual({ configured: false, supported: true })
  })

  it('speaks with the voice it is given instead of the chosen one', async () => {
    respondWith(DONE)

    await cartesia.speak({ text: 'Hi', voice: { id: 'voice-mateo', language: 'es' }, onAudio: vi.fn() })

    expect(sentBody()).toMatchObject({ voice: { id: 'voice-mateo' }, language: 'es' })
  })

  it('lists the voices from Cartesia with the stored key', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [], has_more: false }) })

    const page = await cartesia.listVoices({ query: 'calm', language: 'en', cursor: '' })

    expect(page).toEqual({ voices: [], nextCursor: null })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.cartesia.ai/voices?limit=20&q=calm&language=en')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${API_KEY}`)
  })

  it('looks a voice up on Cartesia', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'voice-clara', name: 'Clara' }) })

    expect(await cartesia.findVoice('voice-clara')).toMatchObject({ id: 'voice-clara', name: 'Clara' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.cartesia.ai/voices/voice-clara?expand[]=preview_file_url')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${API_KEY}`)
  })

  it('downloads the recorded sample of a voice', async () => {
    const headers = new Headers({ 'content-type': 'audio/wav', 'content-length': '2' })
    fetchMock.mockResolvedValue({ ok: true, status: 200, headers, body: [new Uint8Array(2)] })

    const preview = await cartesia.recordedPreview({ previewUrl: 'https://files.cartesia.ai/clara.wav' })

    expect(preview).toEqual({ audio: Buffer.alloc(2), contentType: 'audio/wav' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://files.cartesia.ai/clara.wav')
    expect(options.headers.Authorization).toBe(`Bearer ${API_KEY}`)
    expect(options.redirect).toBe('manual')
  })

  it('asks for the key before browsing voices without one', async () => {
    getCartesiaApiKey.mockResolvedValue(null)

    await expect(cartesia.listVoices({ query: '', language: '', cursor: '' })).rejects.toThrow(
      'Cartesia needs its API key: save it in /admin → Voice.'
    )
    await expect(cartesia.findVoice('voice-clara')).rejects.toThrow(
      'Cartesia needs its API key: save it in /admin → Voice.'
    )
    await expect(cartesia.recordedPreview({ previewUrl: null })).rejects.toThrow(
      'Cartesia needs its API key: save it in /admin → Voice.'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('has nothing to prepare ahead of time', async () => {
    await expect(cartesia.prepare()).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
