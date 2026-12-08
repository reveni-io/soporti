import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { FakeAudioContext, FakeMediaRecorder, installFakeAudio } from '../../../../__tests__/fake-audio.js'
import { VOICE_PHASES, useVoiceConversation } from './useVoiceConversation.js'

const LOUD = 0.2
const QUIET = 0.001
const QUESTION = 'Is checkout down?'

let transcript = QUESTION
let speechStatus = 200

function mockApi() {
  global.fetch = vi.fn(url => {
    if (url === '/api/voice/transcriptions') {
      if (transcript instanceof Error)
        return Promise.resolve({
          ok: false,
          status: transcript.status,
          json: async () => ({ error: transcript.message }),
        })
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ text: transcript }) })
    }
    if (url === '/api/voice/speech') {
      if (speechStatus !== 200)
        return Promise.resolve({ ok: false, status: speechStatus, json: async () => ({ error: 'Unauthorized' }) })
      return Promise.resolve(spokenAudio())
    }
    return Promise.reject(new Error(`Unexpected request to ${url}`))
  })
}

function spokenAudio() {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(4_800))
      controller.close()
    },
  })

  return { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'audio/pcm;rate=24000' }), body }
}

function spokenTexts() {
  return global.fetch.mock.calls
    .filter(([url]) => url === '/api/voice/speech')
    .map(([, options]) => JSON.parse(options.body).text)
}

function assistant(text, extraParts = []) {
  return { role: 'assistant', parts: [...extraParts, { type: 'text', content: text }] }
}

function setup(overrides = {}) {
  const props = {
    token: 'token',
    onLogout: vi.fn(),
    messages: [],
    isLoading: false,
    onSend: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  }
  const hook = renderHook(current => useVoiceConversation(current), { initialProps: props })

  return {
    ...hook,
    props,
    update(changes) {
      Object.assign(props, changes)
      hook.rerender({ ...props })
    },
  }
}

function context() {
  return FakeAudioContext.instances.at(-1)
}

async function speak() {
  context().inputLevel = LOUD
  await act(async () => vi.advanceTimersByTime(500))
  context().inputLevel = QUIET
  await act(async () => vi.advanceTimersByTime(1500))
  vi.useRealTimers()
}

async function startListening(hook) {
  await act(async () => {
    await hook.result.current.start()
  })
  expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING)
}

async function askQuestion(hook) {
  await startListening(hook)
  await speak()
  await waitFor(() => expect(hook.props.onSend).toHaveBeenCalledTimes(1))
}

async function finishSpeaking() {
  await waitFor(() => expect(context().sources.some(source => !source.isFinished)).toBe(true))
  await act(async () => {
    context()
      .sources.filter(source => !source.isFinished)
      .forEach(source => {
        source.isFinished = true
        source.finish()
      })
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  installFakeAudio()
  transcript = QUESTION
  speechStatus = 200
  mockApi()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useVoiceConversation', () => {
  it('starts idle and listens once the microphone opens', async () => {
    const hook = setup()
    expect(hook.result.current.phase).toBe(VOICE_PHASES.IDLE)

    await startListening(hook)

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
    expect(context().resume).toHaveBeenCalledTimes(1)
  })

  it('does not open the microphone twice', async () => {
    const hook = setup()
    await startListening(hook)

    await act(async () => {
      await hook.result.current.start()
    })

    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('explains that the microphone is blocked', async () => {
    navigator.mediaDevices.getUserMedia.mockRejectedValue(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    )
    const hook = setup()

    await act(async () => {
      await hook.result.current.start()
    })

    expect(hook.result.current.phase).toBe(VOICE_PHASES.IDLE)
    expect(hook.result.current.error).toBe('Microphone access is blocked. Allow it in your browser to talk to Soporti.')
    expect(context().close).toHaveBeenCalledTimes(1)
  })

  it('explains a missing microphone and any other start failure', async () => {
    navigator.mediaDevices.getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('none'), { name: 'NotFoundError' })
    )
    const hook = setup()
    await act(async () => {
      await hook.result.current.start()
    })
    expect(hook.result.current.error).toBe('No microphone was found. Connect one and try again.')

    navigator.mediaDevices.getUserMedia.mockRejectedValueOnce(new Error('device busy'))
    await act(async () => {
      await hook.result.current.start()
    })
    expect(hook.result.current.error).toBe('Voice mode could not start: device busy.')
  })

  it('transcribes what the person said and sends it as a voice message', async () => {
    const hook = setup()

    await askQuestion(hook)

    expect(hook.props.onSend).toHaveBeenCalledWith(QUESTION)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.THINKING)
    const [, request] = global.fetch.mock.calls.find(([url]) => url === '/api/voice/transcriptions')
    expect(request.headers).toEqual({ Authorization: 'Bearer token', 'Content-Type': 'audio/webm;codecs=opus' })
  })

  it('reads only the spoken part, right away, and keeps the turn open while the on-screen details stream', async () => {
    const hook = setup()
    await askQuestion(hook)
    const spoken = 'No, it is up. The details are on screen.\n\n---\n\n'

    hook.update({
      messages: [{ role: 'user', content: QUESTION }, assistant(`${spoken}| Carrier | Orders |`)],
      isLoading: true,
    })
    await waitFor(() => expect(spokenTexts()).toEqual(['No, it is up.', 'The details are on screen.']))
    await waitFor(() => expect(context().sources).toHaveLength(2))
    await finishSpeaking()

    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.THINKING))

    hook.update({
      messages: [
        { role: 'user', content: QUESTION },
        assistant(`${spoken}| Carrier | Orders |\n|---|---|\n| SEUR | 712 |`),
      ],
      isLoading: false,
    })
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING))
    expect(spokenTexts()).toEqual(['No, it is up.', 'The details are on screen.'])
  })

  it('reads the answer aloud sentence by sentence while it streams and then listens again', async () => {
    const hook = setup()
    await askQuestion(hook)

    hook.update({
      messages: [{ role: 'user', content: QUESTION }, assistant('Yes, it is up. The deploy')],
      isLoading: true,
    })
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.SPEAKING))
    expect(spokenTexts()).toEqual(['Yes, it is up.'])

    hook.update({
      messages: [{ role: 'user', content: QUESTION }, assistant('Yes, it is up. The deploy went fine.')],
      isLoading: false,
    })
    await waitFor(() => expect(spokenTexts()).toEqual(['Yes, it is up.', 'The deploy went fine.']))
    await waitFor(() => expect(context().sources).toHaveLength(2))
    expect(hook.result.current.phase).toBe(VOICE_PHASES.SPEAKING)
    await finishSpeaking()

    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING))
  })

  it('names the tool it is waiting for while it thinks', async () => {
    const hook = setup()
    await askQuestion(hook)

    hook.update({
      messages: [
        { role: 'user', content: QUESTION },
        { role: 'assistant', parts: [{ type: 'tool_call', tool: 'search_code', done: false }] },
      ],
      isLoading: true,
    })

    expect(hook.result.current.activity).toBe('Searching code')
  })

  it('shows the error of a failed answer and listens again', async () => {
    const hook = setup()
    await askQuestion(hook)

    hook.update({
      messages: [
        { role: 'user', content: QUESTION },
        { role: 'assistant', parts: [{ type: 'error', content: 'Server error' }] },
      ],
      isLoading: false,
    })

    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING))
    expect(hook.result.current.error).toBe('Server error')
  })

  it('listens again when nothing intelligible was said', async () => {
    transcript = '   '
    const hook = setup()
    await startListening(hook)

    await speak()

    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING))
    expect(hook.props.onSend).not.toHaveBeenCalled()
  })

  it('shows a transcription failure and keeps listening', async () => {
    transcript = Object.assign(new Error('Failed to transcribe the recording.'), { status: 500 })
    const hook = setup()
    await startListening(hook)

    await speak()

    await waitFor(() => expect(hook.result.current.error).toBe('Failed to transcribe the recording.'))
    expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING)
  })

  it('logs out when the session expired during the transcription', async () => {
    transcript = Object.assign(new Error('Unauthorized'), { status: 401 })
    const hook = setup()
    await startListening(hook)

    await speak()

    await waitFor(() => expect(hook.props.onLogout).toHaveBeenCalledTimes(1))
    expect(hook.props.onSend).not.toHaveBeenCalled()
  })

  it('logs out when the session expired while reading the answer', async () => {
    speechStatus = 401
    const hook = setup()
    await askQuestion(hook)

    hook.update({ messages: [{ role: 'user', content: QUESTION }, assistant('Yes, it is up.')], isLoading: false })

    await waitFor(() => expect(hook.props.onLogout).toHaveBeenCalledTimes(1))
  })

  it('stops talking and the answer when interrupted', async () => {
    const hook = setup()
    await askQuestion(hook)
    hook.update({ messages: [{ role: 'user', content: QUESTION }, assistant('Yes, it is up. More')], isLoading: true })
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.SPEAKING))

    act(() => hook.result.current.interrupt())

    expect(hook.props.onStop).toHaveBeenCalledTimes(1)
    expect(context().sources[0].stop).toHaveBeenCalledTimes(1)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING)
  })

  it('pauses listening while muted', async () => {
    const hook = setup()
    await startListening(hook)

    act(() => hook.result.current.toggleMute())
    expect(hook.result.current.isMuted).toBe(true)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.PAUSED)

    act(() => hook.result.current.toggleMute())
    expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING)
  })

  it('stays paused after an answer when the microphone is muted', async () => {
    const hook = setup()
    await askQuestion(hook)
    act(() => hook.result.current.toggleMute())

    hook.update({ messages: [{ role: 'user', content: QUESTION }, assistant('')], isLoading: false })

    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.PAUSED))
  })

  it('reads the speech for the lips only while speaking and the microphone while listening', async () => {
    const hook = setup()
    expect(hook.result.current.readActivity()).toBe(0)
    expect(hook.result.current.readSpeech()).toEqual({ level: 0, low: 0, mid: 0, high: 0 })

    await startListening(hook)
    context().inputLevel = 0.05
    expect(hook.result.current.readActivity()).toBeCloseTo(0.3)
    expect(hook.result.current.readSpeech().level).toBe(0)

    await speak()
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.THINKING))
    expect(hook.result.current.readActivity()).toBe(0)

    hook.update({ messages: [{ role: 'user', content: QUESTION }, assistant('Yes, it is up. More')], isLoading: true })
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.SPEAKING))
    expect(hook.result.current.readSpeech().level).toBeGreaterThan(0)
    expect(hook.result.current.readActivity()).toBeGreaterThan(0)
  })

  it('releases the microphone when it ends', async () => {
    const { stream } = installFakeAudio()
    const hook = setup()
    await askQuestion(hook)

    act(() => hook.result.current.end())

    expect(stream.track.stop).toHaveBeenCalledTimes(1)
    expect(context().close).toHaveBeenCalledTimes(1)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.IDLE)
  })

  it('releases the microphone when unmounted', async () => {
    const { stream } = installFakeAudio()
    const hook = setup()
    await startListening(hook)

    hook.unmount()

    expect(stream.track.stop).toHaveBeenCalledTimes(1)
  })

  it('releases a microphone that only opens after the call was ended', async () => {
    const { stream, getUserMedia } = installFakeAudio()
    let grantMicrophone
    getUserMedia.mockImplementation(
      () =>
        new Promise(resolve => {
          grantMicrophone = () => resolve(stream)
        })
    )
    const hook = setup()

    let starting
    await act(async () => {
      starting = hook.result.current.start()
    })
    expect(hook.result.current.phase).toBe(VOICE_PHASES.STARTING)
    act(() => hook.result.current.end())
    await act(async () => {
      grantMicrophone()
      await starting
    })

    expect(stream.track.stop).toHaveBeenCalledTimes(1)
    expect(context().close).toHaveBeenCalledTimes(1)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.IDLE)
    expect(FakeMediaRecorder.instances).toHaveLength(0)
  })

  it('drops what was being transcribed when interrupted', async () => {
    let finishTranscription
    const hook = setup()
    await startListening(hook)
    global.fetch.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishTranscription = () => resolve({ ok: true, status: 200, json: async () => ({ text: QUESTION }) })
        })
    )

    await speak()
    await waitFor(() => expect(hook.result.current.phase).toBe(VOICE_PHASES.TRANSCRIBING))
    act(() => hook.result.current.interrupt())
    await act(async () => {
      finishTranscription()
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    expect(hook.props.onSend).not.toHaveBeenCalled()
    expect(hook.result.current.phase).toBe(VOICE_PHASES.LISTENING)
  })

  it('releases the microphone when the person is signed out', async () => {
    const { stream } = installFakeAudio()
    const hook = setup()
    await startListening(hook)

    hook.update({ token: null })

    expect(stream.track.stop).toHaveBeenCalledTimes(1)
    expect(hook.result.current.phase).toBe(VOICE_PHASES.IDLE)
  })
})
