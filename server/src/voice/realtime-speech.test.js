import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { _resetWarmSpeechForTests, readAloud, warmUpSpeech } from './realtime-speech.js'

class FakeSocket {
  static instances = []

  constructor(url, options) {
    this.url = url
    this.options = options
    this.sent = []
    this.listeners = {}
    this.readyState = 0
    this.close = vi.fn(() => {
      this.readyState = 3
    })
    FakeSocket.instances.push(this)
  }

  addEventListener(type, listener) {
    this.listeners[type] ??= []
    this.listeners[type].push(listener)
  }

  send(data) {
    this.sent.push(JSON.parse(data))
  }

  emit(type, event = {}) {
    if (type === 'open') this.readyState = 1
    this.listeners[type]?.forEach(listener => listener(event))
  }

  receive(payload) {
    this.emit('message', { data: JSON.stringify(payload) })
  }
}

function audioDelta(bytes) {
  return { type: 'response.output_audio.delta', delta: Buffer.from(bytes).toString('base64') }
}

function usedSocket() {
  return FakeSocket.instances.at(-2)
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket)
  _resetWarmSpeechForTests()
  FakeSocket.instances = []
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('readAloud', () => {
  it('asks the realtime model to read the text word for word in the configured voice', () => {
    readAloud({ apiKey: 'sk-test', text: 'El checkout está sano.', voice: 'cedar' })
    const socket = usedSocket()
    socket.emit('open')

    expect(socket.url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini')
    expect(socket.options).toEqual({ headers: { Authorization: 'Bearer sk-test' } })
    expect(socket.sent).toEqual([
      {
        type: 'session.update',
        session: {
          type: 'realtime',
          output_modalities: ['audio'],
          instructions: expect.stringMatching(/exactly as written, word for word.*Spanish from Spain/),
          audio: { output: { format: { type: 'audio/pcm', rate: 24_000 }, voice: 'cedar' } },
        },
      },
      {
        type: 'response.create',
        response: {
          conversation: 'none',
          output_modalities: ['audio'],
          input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'El checkout está sano.' }] }],
        },
      },
    ])
  })

  it('hands each piece of audio over as it arrives and finishes when the response is complete', async () => {
    const onAudio = vi.fn()
    const pending = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash', onAudio })
    const socket = usedSocket()

    socket.receive({ type: 'session.created' })
    socket.emit('message', { data: 'not json' })
    socket.receive(audioDelta([1, 2]))
    socket.receive(audioDelta([3, 4]))
    socket.receive({ type: 'response.done', response: { status: 'completed', usage: { output_tokens: 42 } } })
    socket.emit('close', { code: 1000 })

    await expect(pending).resolves.toEqual({ output_tokens: 42 })
    expect(onAudio).toHaveBeenCalledTimes(2)
    expect([...onAudio.mock.calls[0][0]]).toEqual([1, 2])
    expect([...onAudio.mock.calls[1][0]]).toEqual([3, 4])
    expect(socket.close).toHaveBeenCalledTimes(1)
  })

  it('ignores events named like built-in object properties instead of finishing early', async () => {
    const pending = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash', onAudio: vi.fn() })
    const socket = usedSocket()

    socket.receive({ type: 'constructor' })
    socket.receive({ type: 'toString' })

    expect(socket.close).not.toHaveBeenCalled()
    socket.receive({ type: 'response.done', response: { status: 'completed' } })
    await expect(pending).resolves.toBeNull()
  })

  it('fails with the reason OpenAI gives in an error event', async () => {
    const pending = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })

    usedSocket().receive({ type: 'error', error: { type: 'invalid_request_error', message: 'Invalid voice' } })

    await expect(pending).rejects.toThrow('OpenAI could not read the answer aloud: Invalid voice.')
    expect(usedSocket().close).toHaveBeenCalledTimes(1)
  })

  it('fails when the response does not complete, naming why when OpenAI says', async () => {
    const failed = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    usedSocket().receive({
      type: 'response.done',
      response: {
        status: 'failed',
        status_details: { type: 'failed', error: { type: 'server_error', code: 'rate_limit_exceeded' } },
      },
    })
    const filtered = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    usedSocket().receive({
      type: 'response.done',
      response: { status: 'incomplete', status_details: { type: 'incomplete', reason: 'content_filter' } },
    })
    const cancelled = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    usedSocket().receive({ type: 'response.done', response: { status: 'cancelled' } })

    await expect(failed).rejects.toThrow('OpenAI could not read the answer aloud: rate_limit_exceeded.')
    await expect(filtered).rejects.toThrow('OpenAI could not read the answer aloud: content_filter.')
    await expect(cancelled).rejects.toThrow('OpenAI could not read the answer aloud: status cancelled.')
  })

  it('fails when the connection drops or cannot be made', async () => {
    const dropped = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    usedSocket().emit('close', { code: 1006 })
    const unreachable = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    usedSocket().emit('error')

    await expect(dropped).rejects.toThrow('the connection closed (1006)')
    await expect(unreachable).rejects.toThrow('Could not reach OpenAI to read the answer aloud.')
  })

  it('gives up when OpenAI takes too long', async () => {
    vi.useFakeTimers()
    const pending = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash' })
    const outcome = expect(pending).rejects.toThrow('OpenAI took too long to read the answer aloud.')

    vi.advanceTimersByTime(30_000)

    await outcome
    expect(usedSocket().close).toHaveBeenCalledTimes(1)
  })

  it('stops and closes the connection when the listener goes away', async () => {
    const controller = new AbortController()
    const pending = readAloud({ apiKey: 'sk-test', text: 'Hi', voice: 'ash', signal: controller.signal })

    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(usedSocket().close).toHaveBeenCalledTimes(1)
  })

  it('does not connect at all when the request was already cancelled', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      readAloud({ apiKey: 'sk', text: 'Hi', voice: 'ash', signal: controller.signal })
    ).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(FakeSocket.instances).toHaveLength(0)
  })

  it('explains which Node.js it needs when there is no WebSocket', async () => {
    vi.stubGlobal('WebSocket', undefined)

    await expect(readAloud({ apiKey: 'sk', text: 'Hi', voice: 'ash' })).rejects.toThrow(
      'Reading answers aloud needs Node.js 22 or later.'
    )
  })

  it('reads the next sentence over a connection opened ahead of time, skipping the handshake', () => {
    readAloud({ apiKey: 'sk-test', text: 'Uno.', voice: 'ash' })
    const warm = FakeSocket.instances[1]
    warm.emit('open')

    expect(warm.sent.map(message => message.type)).toEqual(['session.update'])

    readAloud({ apiKey: 'sk-test', text: 'Dos.', voice: 'ash' })

    expect(warm.sent.map(message => message.type)).toEqual(['session.update', 'response.create'])
    expect(warm.sent[1].response.input[0].content[0].text).toBe('Dos.')
    expect(FakeSocket.instances).toHaveLength(3)
  })

  it('keeps a single connection ready however often it is asked to warm up', () => {
    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })
    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })

    expect(FakeSocket.instances).toHaveLength(1)
  })

  it('opens a fresh connection when the voice or the key changed', () => {
    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })
    const stale = FakeSocket.instances[0]

    readAloud({ apiKey: 'sk-test', text: 'Hola.', voice: 'cedar' })
    const fresh = usedSocket()
    fresh.emit('open')

    expect(stale.close).toHaveBeenCalledTimes(1)
    expect(fresh).not.toBe(stale)
    expect(fresh.sent[0].session.audio.output.voice).toBe('cedar')
  })

  it('lets go of a connection nobody used for a minute', () => {
    vi.useFakeTimers()
    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })
    const idle = FakeSocket.instances[0]

    vi.advanceTimersByTime(60_000)
    readAloud({ apiKey: 'sk-test', text: 'Hola.', voice: 'ash' })

    expect(idle.close).toHaveBeenCalledTimes(1)
    expect(usedSocket()).not.toBe(idle)
  })

  it('forgets a ready connection that OpenAI closed on its own', () => {
    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })
    const dropped = FakeSocket.instances[0]
    dropped.emit('close', { code: 1001 })

    readAloud({ apiKey: 'sk-test', text: 'Hola.', voice: 'ash' })

    expect(usedSocket()).not.toBe(dropped)
  })

  it('does not warm up a server without WebSocket', () => {
    vi.stubGlobal('WebSocket', undefined)

    warmUpSpeech({ apiKey: 'sk-test', voice: 'ash' })

    expect(FakeSocket.instances).toHaveLength(0)
  })
})
