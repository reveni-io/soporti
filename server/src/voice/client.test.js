import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getOpenAIApiKey = vi.fn()
vi.mock('../llm/settings.js', () => ({ getOpenAIApiKey }))

const getVoice = vi.fn()
const isVoiceEnabled = vi.fn()
const getSpeechProviderId = vi.fn()
const getCartesiaApiKey = vi.fn()
const getCartesiaVoice = vi.fn()
const isCartesiaConfigured = vi.fn()
vi.mock('./settings.js', () => ({
  getVoice,
  isVoiceEnabled,
  getSpeechProviderId,
  getCartesiaApiKey,
  getCartesiaVoice,
  isCartesiaConfigured,
}))

const readAloud = vi.fn()
const warmUpSpeech = vi.fn()
const isReadAloudSupported = vi.fn()
vi.mock('./realtime-speech.js', () => ({
  readAloud,
  warmUpSpeech,
  isReadAloudSupported,
  SPEECH_MODEL: 'gpt-realtime-2.1-mini',
}))

const traced = []
const traceVoiceCall = vi.fn(async (span, call) => {
  const outcome = await call()
  traced.push({ span, outcome })
  return outcome.result
})
vi.mock('./tracing.js', () => ({ traceVoiceCall }))

const {
  findVoice,
  getActiveVoice,
  getVoiceReadiness,
  isSpeechReady,
  isVoiceAvailable,
  listVoices,
  prepareSpeech,
  previewVoice,
  recordSpeech,
  synthesizeSpeech,
  transcribeSpeech,
} = await import('./client.js')
const { SpeechProviderError } = await import('./speech-error.js')

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  traced.length = 0
  vi.stubGlobal('fetch', fetchMock)
  getOpenAIApiKey.mockResolvedValue('sk-test')
  getVoice.mockResolvedValue('cedar')
  isVoiceEnabled.mockResolvedValue(true)
  isReadAloudSupported.mockReturnValue(true)
  getSpeechProviderId.mockResolvedValue(null)
  getCartesiaApiKey.mockResolvedValue('sk_car_TestKey1234567890abcd')
  getCartesiaVoice.mockResolvedValue({ id: 'voice-clara', name: 'Clara', language: 'en' })
  isCartesiaConfigured.mockResolvedValue(true)
})

function cartesiaStream(...events) {
  const encoder = new TextEncoder()
  const body = {
    async *[Symbol.asyncIterator]() {
      for (const event of events) yield encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
    },
  }

  return { ok: true, status: 200, body }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('transcribeSpeech', () => {
  it('sends the recording to the transcription model and returns the trimmed text', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ text: '  is checkout down?  ' }) })

    const text = await transcribeSpeech({ audio: Buffer.from('audio'), mimeType: 'audio/webm', extension: 'webm' })

    expect(text).toBe('is checkout down?')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions')
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({ Authorization: 'Bearer sk-test' })
    expect(options.body.get('model')).toBe('gpt-transcribe')
    expect(options.body.get('file').name).toBe('speech.webm')
    expect(options.body.get('file').type).toBe('audio/webm')
  })

  it('records the call with what it heard and the seconds of audio it was billed for', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ text: 'hola', usage: { type: 'duration', seconds: 3.2 } }),
    })

    await transcribeSpeech({ audio: Buffer.alloc(2_048), mimeType: 'audio/webm', extension: 'webm', userId: 7 })

    expect(traced).toEqual([
      {
        span: { name: 'Voice transcription', model: 'gpt-transcribe', userId: 7, input: 'audio/webm, 2 KB' },
        outcome: { result: 'hola', output: 'hola', usage: { details: { input_audio_seconds: 3.2 } } },
      },
    ])
  })

  it('returns an empty string when the response carries no text', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })

    expect(await transcribeSpeech({ audio: Buffer.from('a'), mimeType: 'audio/mp4', extension: 'mp4' })).toBe('')
  })

  it('fails with the upstream status when OpenAI rejects the recording', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => 'Invalid file format.' })

    await expect(
      transcribeSpeech({ audio: Buffer.from('a'), mimeType: 'audio/webm', extension: 'webm' })
    ).rejects.toThrow('OpenAI could not transcribe the audio (HTTP 400): Invalid file format.')
  })

  it('still reports the status when the error body cannot be read', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => Promise.reject(new Error('gone')) })

    await expect(
      transcribeSpeech({ audio: Buffer.from('a'), mimeType: 'audio/webm', extension: 'webm' })
    ).rejects.toThrow('(HTTP 500): ')
  })

  it('asks for an OpenAI key in /admin when none is configured', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    await expect(
      transcribeSpeech({ audio: Buffer.from('a'), mimeType: 'audio/webm', extension: 'webm' })
    ).rejects.toThrow('configure it in /admin')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('synthesizeSpeech', () => {
  it('reads the text aloud in the configured voice, handing the audio over as it arrives', async () => {
    const chunk = Buffer.alloc(48_000)
    readAloud.mockImplementation(async ({ onAudio: forward }) => {
      forward(chunk)
      return { input_tokens: 90, output_tokens: 120, output_token_details: { text_tokens: 20, audio_tokens: 100 } }
    })
    const controller = new AbortController()
    const onAudio = vi.fn()

    await synthesizeSpeech('Checkout is fine.', { signal: controller.signal, onAudio, userId: 7 })

    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud).toHaveBeenCalledWith({
      apiKey: 'sk-test',
      text: 'Checkout is fine.',
      voice: 'cedar',
      signal: controller.signal,
      onAudio: expect.any(Function),
    })
    expect(onAudio).toHaveBeenCalledWith(chunk)
    expect(traced).toEqual([
      {
        span: { name: 'Voice speech (OpenAI)', model: 'gpt-realtime-2.1-mini', userId: 7, input: 'Checkout is fine.' },
        outcome: {
          result: undefined,
          output: '1.0 s of speech',
          usage: {
            input_tokens: 90,
            output_tokens: 120,
            details: { input: 90, input_cache_read: 0, output: 20, output_audio: 100 },
          },
        },
      },
    ])
  })

  it('asks for an OpenAI key in /admin when none is configured', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    await expect(synthesizeSpeech('Hi', { onAudio: vi.fn() })).rejects.toThrow('configure it in /admin → LLM')
    expect(readAloud).not.toHaveBeenCalled()
  })

  it('records the reading with no usage when the provider reports none', async () => {
    readAloud.mockResolvedValue(null)

    await synthesizeSpeech('Hi', { onAudio: vi.fn(), userId: 7 })

    expect(traced).toEqual([
      {
        span: { name: 'Voice speech (OpenAI)', model: 'gpt-realtime-2.1-mini', userId: 7, input: 'Hi' },
        outcome: { result: undefined, output: '0.0 s of speech', usage: null },
      },
    ])
  })
})

describe('synthesizeSpeech with Cartesia', () => {
  it('reads the text aloud with Cartesia once an admin picks it, recording the characters it read', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    const audio = Buffer.alloc(4_800, 1)
    fetchMock.mockResolvedValue(
      cartesiaStream(
        { type: 'chunk', done: false, status_code: 206, step_time: 5, data: audio.toString('base64') },
        { type: 'done', done: true, status_code: 206 }
      )
    )
    const onAudio = vi.fn()

    await synthesizeSpeech('Hola, ¿qué tal?', { onAudio, userId: 7 })

    expect(readAloud).not.toHaveBeenCalled()
    expect(onAudio).toHaveBeenCalledTimes(1)
    expect(onAudio).toHaveBeenCalledWith(audio)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      model_id: 'sonic-3.6',
      transcript: 'Hola, ¿qué tal?',
      voice: { id: 'voice-clara' },
      language: 'es',
    })
    expect(traced).toEqual([
      {
        span: { name: 'Voice speech (Cartesia)', model: 'sonic-3.6', userId: 7, input: 'Hola, ¿qué tal?' },
        outcome: { result: undefined, output: '0.1 s of speech', usage: { details: { characters: 15 } } },
      },
    ])
  })

  it('reads in the language the caller gives', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    fetchMock.mockResolvedValue(cartesiaStream({ type: 'done', done: true, status_code: 206 }))

    await synthesizeSpeech('Checkout', { onAudio: vi.fn(), language: 'en' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).language).toBe('en')
  })

  it('goes back to OpenAI when an admin switches back, keeping its voice', async () => {
    getSpeechProviderId.mockResolvedValue('openai')
    readAloud.mockResolvedValue(null)

    await synthesizeSpeech('Hi', { onAudio: vi.fn() })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud.mock.calls[0][0].voice).toBe('cedar')
  })

  it('never falls back to OpenAI when Cartesia fails', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => '{"title":"Unauthorized"}' })

    await expect(synthesizeSpeech('Hi', { onAudio: vi.fn() })).rejects.toThrow('Cartesia rejected the API key')
    expect(readAloud).not.toHaveBeenCalled()
  })
})

describe('getActiveVoice', () => {
  it('names the provider and the voice an admin picked', async () => {
    expect(await getActiveVoice()).toEqual({ provider: 'openai', id: 'cedar' })

    getSpeechProviderId.mockResolvedValue('cartesia')
    expect(await getActiveVoice()).toEqual({ provider: 'cartesia', id: 'voice-clara' })
  })

  it('has no voice while Cartesia has none picked', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    getCartesiaVoice.mockResolvedValue(null)

    expect(await getActiveVoice()).toEqual({ provider: 'cartesia', id: null })
  })
})

describe('recordSpeech', () => {
  it('fails with a reason to show when the provider sends no audio, so nothing silent is kept', async () => {
    fetchMock.mockResolvedValue(cartesiaStream({ type: 'done' }))

    const error = await recordSpeech('Pick the day.', {
      voice: { provider: 'cartesia', id: 'voice-mateo' },
      language: 'en',
    }).catch(err => err)

    expect(error.userMessage).toBe('The voice provider sent no audio. Try again in a moment.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      transcript: 'Pick the day.',
      voice: { id: 'voice-mateo' },
      language: 'en',
    })
  })

  it('records the whole text with the voice it is given, in its language, under its own span', async () => {
    const first = Buffer.alloc(2_400, 1)
    const second = Buffer.alloc(2_400, 2)

    fetchMock.mockResolvedValue(
      cartesiaStream(
        { type: 'chunk', data: first.toString('base64') },
        { type: 'chunk', data: second.toString('base64') },
        { type: 'done' }
      )
    )

    const pcm = await recordSpeech('Pick the day.', {
      voice: { provider: 'cartesia', id: 'voice-mateo' },
      language: 'en',
      userId: 7,
    })

    expect(pcm).toEqual(Buffer.concat([first, second]))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      transcript: 'Pick the day.',
      voice: { id: 'voice-mateo' },
      language: 'en',
    })
    expect(traced).toEqual([
      {
        span: { name: 'Video voiceover (Cartesia)', model: 'sonic-3.6', userId: 7, input: 'Pick the day.' },
        outcome: { result: undefined, output: '0.1 s of speech', usage: { details: { characters: 13 } } },
      },
    ])
  })

  it('records with the provider of the voice it is given even after an admin switched providers', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    readAloud.mockImplementation(async ({ onAudio: forward }) => {
      forward(Buffer.alloc(10))
      return null
    })

    const pcm = await recordSpeech('Hi', { voice: { provider: 'openai', id: 'marin' }, language: 'en' })

    expect(pcm).toEqual(Buffer.alloc(10))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud.mock.calls[0][0].voice).toBe('marin')
  })

  it('turns a plain failure of the voice provider into a provider error, without a reason to show', async () => {
    readAloud.mockRejectedValue(new Error('Realtime speech error: invalid_api_key'))

    const error = await recordSpeech('Hi', { voice: { provider: 'openai', id: 'marin' }, language: 'en' }).catch(
      err => err
    )

    expect(error).toBeInstanceOf(SpeechProviderError)
    expect(error.message).toBe('Realtime speech error: invalid_api_key')
    expect(error.userMessage).toBeNull()
    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud.mock.calls[0][0]).toMatchObject({ text: 'Hi', voice: 'marin' })
  })

  it('lets a cancelled recording fail as it is', async () => {
    const controller = new AbortController()
    const aborted = new Error('aborted')

    readAloud.mockImplementation(async () => {
      controller.abort()
      throw aborted
    })

    const error = await recordSpeech('Hi', {
      voice: { provider: 'openai', id: 'marin' },
      language: 'en',
      signal: controller.signal,
    }).catch(err => err)

    expect(error).toBe(aborted)
  })
})

describe('prepareSpeech', () => {
  it('opens nothing ahead of time with Cartesia', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')

    await prepareSpeech()

    expect(warmUpSpeech).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('opens a connection for the next answer ahead of time, in the configured voice', async () => {
    await prepareSpeech()

    expect(warmUpSpeech).toHaveBeenCalledTimes(1)
    expect(warmUpSpeech).toHaveBeenCalledWith({ apiKey: 'sk-test', voice: 'cedar' })
  })

  it('does nothing without an OpenAI key', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    await prepareSpeech()

    expect(warmUpSpeech).not.toHaveBeenCalled()
  })
})

describe('getVoiceReadiness', () => {
  it('reports that it can listen and speak with an OpenAI key on a server that can read aloud', async () => {
    expect(await getVoiceReadiness()).toEqual({
      listeningConfigured: true,
      speechConfigured: true,
      speechSupported: true,
    })
  })

  it('reports what is missing without an OpenAI key on a server that cannot read aloud', async () => {
    getOpenAIApiKey.mockResolvedValue(null)
    isReadAloudSupported.mockReturnValue(false)

    expect(await getVoiceReadiness()).toEqual({
      listeningConfigured: false,
      speechConfigured: false,
      speechSupported: false,
    })
  })
})

describe('getVoiceReadiness with Cartesia', () => {
  it('needs the OpenAI key to listen and the Cartesia key and voice to speak', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    getOpenAIApiKey.mockResolvedValue(null)
    isCartesiaConfigured.mockResolvedValue(false)

    expect(await getVoiceReadiness()).toEqual({
      listeningConfigured: false,
      speechConfigured: false,
      speechSupported: true,
    })
  })

  it('does not need Node.js 22 to speak with Cartesia', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    isReadAloudSupported.mockReturnValue(false)

    expect(await isVoiceAvailable()).toBe(true)
  })
})

describe('isVoiceAvailable', () => {
  it('is available when it is on, there is an OpenAI key and the server can read aloud', async () => {
    expect(await isVoiceAvailable()).toBe(true)
  })

  it('is unavailable while an admin has not turned it on', async () => {
    isVoiceEnabled.mockResolvedValue(false)

    expect(await isVoiceAvailable()).toBe(false)
  })

  it('is unavailable without an OpenAI key', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    expect(await isVoiceAvailable()).toBe(false)
  })

  it('is unavailable when the server cannot read answers aloud', async () => {
    isReadAloudSupported.mockReturnValue(false)

    expect(await isVoiceAvailable()).toBe(false)
  })
})

describe('isSpeechReady', () => {
  it('can speak with Cartesia while voice mode is off and there is no OpenAI key to listen', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    isVoiceEnabled.mockResolvedValue(false)
    getOpenAIApiKey.mockResolvedValue(null)

    expect(await isSpeechReady()).toBe(true)
  })

  it('cannot speak while the active provider is not set up or cannot run on this server', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    getCartesiaVoice.mockResolvedValue(null)
    expect(await isSpeechReady()).toBe(false)

    getSpeechProviderId.mockResolvedValue('openai')
    isReadAloudSupported.mockReturnValue(false)
    expect(await isSpeechReady()).toBe(false)
  })
})

describe('listVoices', () => {
  it('lists the voices of the provider it is asked about', async () => {
    const page = await listVoices('openai', { query: 'cor', language: '', cursor: '' })

    expect(page).toEqual({
      voices: [{ id: 'coral', name: 'Coral', description: '', language: null }],
      nextCursor: null,
    })
  })
})

describe('findVoice', () => {
  it('looks a voice up with the provider it is asked about', async () => {
    expect(await findVoice('openai', 'ash')).toEqual({ id: 'ash', name: 'Ash', description: '', language: null })
  })
})

describe('previewVoice', () => {
  function voiceResponse(voice) {
    return { ok: true, status: 200, json: async () => voice }
  }

  it('plays the sample Cartesia has recorded for the voice', async () => {
    const headers = new Headers({ 'content-type': 'audio/mpeg', 'content-length': '2' })
    fetchMock
      .mockResolvedValueOnce(
        voiceResponse({
          id: 'voice-iris',
          name: 'Iris',
          language: 'en',
          preview_file_url: 'https://files.cartesia.ai/iris.mp3',
        })
      )
      .mockResolvedValueOnce({ ok: true, status: 200, headers, body: [Uint8Array.from([1, 2])] })

    const preview = await previewVoice('cartesia', 'voice-iris', { userId: 7 })

    expect(preview).toEqual({ audio: Buffer.from([1, 2]), contentType: 'audio/mpeg' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.cartesia.ai/voices/voice-iris?expand[]=preview_file_url'
    )
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://files.cartesia.ai/iris.mp3')
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toMatch(/^Bearer sk_car_/)
    expect(traced).toEqual([])
  })

  it('reads a short sentence in the voice when Cartesia has no sample, as a WAV the browser can play', async () => {
    const pcm = Buffer.alloc(480, 2)
    fetchMock
      .mockResolvedValueOnce(
        voiceResponse({ id: 'voice-mateo', name: 'Mateo', language: 'es', preview_file_url: null })
      )
      .mockResolvedValueOnce(
        cartesiaStream(
          { type: 'chunk', done: false, status_code: 206, step_time: 5, data: pcm.toString('base64') },
          { type: 'done', done: true, status_code: 206 }
        )
      )

    const preview = await previewVoice('cartesia', 'voice-mateo', { userId: 7 })

    expect(preview.contentType).toBe('audio/wav')
    expect(preview.audio.toString('ascii', 0, 4)).toBe('RIFF')
    expect(preview.audio.subarray(44)).toEqual(pcm)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.cartesia.ai/voices/voice-mateo?expand[]=preview_file_url'
    )
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://api.cartesia.ai/tts/sse')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      transcript: 'Hola, así sueno cuando leo las respuestas en voz alta.',
      voice: { id: 'voice-mateo' },
      language: 'es',
    })
    expect(traced).toHaveLength(1)
    expect(traced[0].span).toEqual({
      name: 'Voice preview (Cartesia)',
      model: 'sonic-3.6',
      userId: 7,
      input: 'Hola, así sueno cuando leo las respuestas en voz alta.',
    })
  })

  it.each([
    ['fr', 'fr', 'Bonjour, voici ma voix quand je lis les réponses à voix haute.'],
    ['pt_BR', 'pt', 'Olá, é assim que eu soo quando leio as respostas em voz alta.'],
    ['ja', 'en', 'Hi, this is how I sound when I read the answers aloud.'],
  ])('reads the sentence of a voice in %s in %s', async (voiceLanguage, language, transcript) => {
    fetchMock
      .mockResolvedValueOnce(
        voiceResponse({ id: 'voice-lune', name: 'Lune', language: voiceLanguage, preview_file_url: null })
      )
      .mockResolvedValueOnce(cartesiaStream({ type: 'done', done: true, status_code: 206 }))

    await previewVoice('cartesia', 'voice-lune', { userId: 7 })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ transcript, language })
  })

  it('reads a short English sentence in an OpenAI voice', async () => {
    readAloud.mockImplementation(async ({ onAudio: forward }) => {
      forward(Buffer.from([5, 6]))
      return null
    })

    const preview = await previewVoice('openai', 'sage', { userId: 7 })

    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud.mock.calls[0][0]).toMatchObject({
      voice: 'sage',
      text: 'Hi, this is how I sound when I read the answers aloud.',
    })
    expect(preview.contentType).toBe('audio/wav')
    expect([...preview.audio.subarray(44)]).toEqual([5, 6])
    expect(traced[0].span.name).toBe('Voice preview (OpenAI)')
  })

  it('returns null for a voice the provider does not have', async () => {
    expect(await previewVoice('openai', 'nova', { userId: 7 })).toBeNull()
    expect(readAloud).not.toHaveBeenCalled()
  })
})
