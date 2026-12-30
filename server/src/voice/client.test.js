import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getOpenAIApiKey = vi.fn()
vi.mock('../llm/settings.js', () => ({ getOpenAIApiKey }))

const getVoice = vi.fn()
const isVoiceEnabled = vi.fn()
vi.mock('./settings.js', () => ({ getVoice, isVoiceEnabled }))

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

const { getVoiceReadiness, isVoiceAvailable, prepareSpeech, synthesizeSpeech, transcribeSpeech } =
  await import('./client.js')

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  traced.length = 0
  vi.stubGlobal('fetch', fetchMock)
  getOpenAIApiKey.mockResolvedValue('sk-test')
  getVoice.mockResolvedValue('cedar')
  isVoiceEnabled.mockResolvedValue(true)
  isReadAloudSupported.mockReturnValue(true)
})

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
        span: { name: 'Voice speech', model: 'gpt-realtime-2.1-mini', userId: 7, input: 'Checkout is fine.' },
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
        span: { name: 'Voice speech', model: 'gpt-realtime-2.1-mini', userId: 7, input: 'Hi' },
        outcome: { result: undefined, output: '0.0 s of speech', usage: null },
      },
    ])
  })
})

describe('prepareSpeech', () => {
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
