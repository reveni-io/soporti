import { describe, it, expect, vi, beforeEach } from 'vitest'

const getOpenAIApiKey = vi.fn()
vi.mock('../llm/settings.js', () => ({ getOpenAIApiKey }))

const readAloud = vi.fn()
const warmUpSpeech = vi.fn()
const isReadAloudSupported = vi.fn()
vi.mock('./realtime-speech.js', () => ({
  readAloud,
  warmUpSpeech,
  isReadAloudSupported,
  SPEECH_MODEL: 'gpt-realtime-2.1-mini',
}))

const getVoice = vi.fn()
vi.mock('./settings.js', () => ({ getVoice }))

const openai = await import('./openai-speech.js')

beforeEach(() => {
  vi.clearAllMocks()
  getOpenAIApiKey.mockResolvedValue('sk-test')
  isReadAloudSupported.mockReturnValue(true)
  getVoice.mockResolvedValue('marin')
})

describe('openai speech provider', () => {
  it('names itself and the model that reads aloud', () => {
    expect(openai.id).toBe('openai')
    expect(openai.label).toBe('OpenAI')
    expect(openai.model).toBe('gpt-realtime-2.1-mini')
  })

  it('reads the text aloud in the chosen voice with the OpenAI key and reports the tokens it used', async () => {
    const signal = new AbortController().signal
    const onAudio = vi.fn()
    readAloud.mockResolvedValue({
      input_tokens: 50,
      output_tokens: 80,
      input_token_details: { cached_tokens: 10 },
      output_token_details: { text_tokens: 5, audio_tokens: 75 },
    })

    const usage = await openai.speak({ text: 'Hello', signal, onAudio })

    expect(readAloud).toHaveBeenCalledTimes(1)
    expect(readAloud).toHaveBeenCalledWith({ apiKey: 'sk-test', text: 'Hello', voice: 'marin', signal, onAudio })
    expect(usage).toEqual({
      input_tokens: 50,
      output_tokens: 80,
      details: { input: 40, input_cache_read: 10, output: 5, output_audio: 75 },
    })
  })

  it('asks for the OpenAI key in /admin before reading anything aloud without one', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    await expect(openai.speak({ text: 'Hello', onAudio: vi.fn() })).rejects.toThrow('configure it in /admin → LLM')
    expect(readAloud).not.toHaveBeenCalled()
  })

  it('is ready with an OpenAI key on a server that can read aloud', async () => {
    expect(await openai.speechReadiness()).toEqual({ configured: true, supported: true })
  })

  it('reports the missing key and the server that cannot read aloud', async () => {
    getOpenAIApiKey.mockResolvedValue('')
    isReadAloudSupported.mockReturnValue(false)

    expect(await openai.speechReadiness()).toEqual({ configured: false, supported: false })
  })

  it('opens the connection for the next answer ahead of time in the chosen voice', async () => {
    getVoice.mockResolvedValue('coral')

    await openai.prepare()

    expect(warmUpSpeech).toHaveBeenCalledTimes(1)
    expect(warmUpSpeech).toHaveBeenCalledWith({ apiKey: 'sk-test', voice: 'coral' })
  })

  it('prepares nothing without an OpenAI key', async () => {
    getOpenAIApiKey.mockResolvedValue(null)

    await openai.prepare()

    expect(warmUpSpeech).not.toHaveBeenCalled()
  })
})
