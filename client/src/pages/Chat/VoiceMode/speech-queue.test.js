import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FakeAudioContext } from '../../../__tests__/fake-audio.js'
import { createSpeechQueue } from './speech-queue.js'

const SAMPLE_RATE = 24_000
const TENTH_OF_A_SECOND = 2_400

function pcmBytes(sampleCount) {
  return new Uint8Array(sampleCount * 2)
}

function audioResponse(body) {
  return { ok: true, status: 200, headers: new Headers({ 'Content-Type': `audio/pcm;rate=${SAMPLE_RATE}` }), body }
}

function finishedAudio(sampleCount = TENTH_OF_A_SECOND) {
  return audioResponse(
    new ReadableStream({
      start(controller) {
        controller.enqueue(pcmBytes(sampleCount))
        controller.close()
      },
    })
  )
}

function streamingAudio() {
  let controller = null
  const response = audioResponse(
    new ReadableStream({
      start(streamController) {
        controller = streamController
      },
    })
  )

  return {
    response,
    push: bytes => controller.enqueue(bytes),
    end: () => controller.close(),
    fail: err => controller.error(err),
  }
}

function setup(synthesize = vi.fn(() => Promise.resolve(finishedAudio()))) {
  const audioContext = new FakeAudioContext()
  const callbacks = { onSpeak: vi.fn(), onIdle: vi.fn(), onError: vi.fn() }
  const queue = createSpeechQueue({ audioContext, synthesize, ...callbacks })

  return { audioContext, queue, synthesize, ...callbacks }
}

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0))
}

function finishAll(audioContext) {
  audioContext.sources.forEach(source => source.finish())
}

beforeEach(() => {
  FakeAudioContext.instances = []
})

describe('createSpeechQueue', () => {
  it('asks for every chunk at once and plays them back to back without gaps', async () => {
    const { audioContext, queue, synthesize, onSpeak, onIdle } = setup()

    queue.speak('First sentence.')
    queue.speak('Second sentence.')
    await settle()

    expect(synthesize).toHaveBeenCalledTimes(2)
    expect(synthesize).toHaveBeenNthCalledWith(1, 'First sentence.', expect.any(AbortSignal))
    expect(synthesize).toHaveBeenNthCalledWith(2, 'Second sentence.', expect.any(AbortSignal))
    expect(onSpeak.mock.calls).toEqual([['First sentence.'], ['Second sentence.']])
    const [first, second] = audioContext.sources
    expect(first.start).toHaveBeenCalledWith(0.05)
    expect(second.start).toHaveBeenCalledWith(0.15000000000000002)
    expect(first.buffer.sampleRate).toBe(SAMPLE_RATE)
    expect(onIdle).not.toHaveBeenCalled()
    expect(queue.isBusy()).toBe(true)

    finishAll(audioContext)
    await settle()

    expect(onIdle).toHaveBeenCalledTimes(1)
    expect(queue.isBusy()).toBe(false)
  })

  it('starts talking as soon as the first audio arrives, keeping half samples for the next piece', async () => {
    const audio = streamingAudio()
    const { audioContext, queue, onSpeak } = setup(vi.fn(() => Promise.resolve(audio.response)))

    queue.speak('A long answer.')
    audio.push(pcmBytes(TENTH_OF_A_SECOND))
    audio.push(new Uint8Array(3))
    await settle()

    expect(onSpeak).toHaveBeenCalledWith('A long answer.')
    expect(audioContext.sources).toHaveLength(1)
    expect(audioContext.sources[0].buffer.length).toBe(TENTH_OF_A_SECOND)

    audio.push(new Uint8Array(1))
    audio.end()
    await settle()

    expect(audioContext.sources).toHaveLength(2)
    expect(audioContext.sources[1].buffer.length).toBe(2)
    expect(onSpeak).toHaveBeenCalledTimes(1)
  })

  it('keeps playing a chunk that arrives while the last one is still being heard', async () => {
    const { audioContext, queue, onIdle } = setup()

    queue.speak('First sentence.')
    await settle()
    queue.speak('Second sentence.')
    await settle()

    expect(audioContext.sources[1].start).toHaveBeenCalledWith(0.15000000000000002)
    audioContext.sources[0].finish()
    await settle()
    expect(onIdle).not.toHaveBeenCalled()

    audioContext.sources[1].finish()
    await settle()
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('stops talking, cancels the downloads and drops what was left', async () => {
    const signals = []
    const audio = streamingAudio()
    const synthesize = vi.fn((_text, signal) => {
      signals.push(signal)
      return Promise.resolve(audio.response)
    })
    const { audioContext, queue, onIdle, onError } = setup(synthesize)

    queue.speak('First sentence.')
    queue.speak('Second sentence.')
    audio.push(pcmBytes(TENTH_OF_A_SECOND))
    await settle()
    queue.stop()
    await settle()

    expect(audioContext.sources[0].stop).toHaveBeenCalledTimes(1)
    expect(signals.map(signal => signal.aborted)).toEqual([true, true])
    expect(onIdle).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
    expect(queue.isBusy()).toBe(false)
  })

  it('speaks again after being stopped', async () => {
    const { audioContext, queue, onSpeak, onIdle } = setup()

    queue.speak('Interrupted.')
    queue.stop()
    queue.speak('Next answer.')
    await settle()
    finishAll(audioContext)
    await settle()

    expect(onSpeak).toHaveBeenLastCalledWith('Next answer.')
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('skips a chunk it could not load and reports the error', async () => {
    const synthesize = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to read the answer aloud'))
      .mockImplementation(() => Promise.resolve(finishedAudio()))
    const { queue, onSpeak, onError } = setup(synthesize)

    queue.speak('Broken.')
    queue.speak('Working.')
    await settle()

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Failed to read the answer aloud' }))
    expect(onSpeak).toHaveBeenCalledTimes(1)
    expect(onSpeak).toHaveBeenCalledWith('Working.')
  })

  it('explains in plain words when the audio is cut off halfway', async () => {
    const audio = streamingAudio()
    const { queue, onError, onIdle } = setup(vi.fn(() => Promise.resolve(audio.response)))

    queue.speak('Hello.')
    audio.push(pcmBytes(TENTH_OF_A_SECOND))
    await settle()
    audio.fail(new TypeError('network error'))
    await settle()

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'The spoken answer was cut off. Check your connection.' })
    )
    expect(onIdle).not.toHaveBeenCalled()
  })

  it('stays quiet about a request aborted on purpose', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const { queue, onError, onIdle } = setup(vi.fn().mockRejectedValue(abort))

    queue.speak('Hello.')
    await settle()

    expect(onError).not.toHaveBeenCalled()
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('reads silence while nothing plays and the speech levels while it talks', async () => {
    const { audioContext, queue } = setup()

    expect(queue.readLevels()).toEqual({ level: 0, low: 0, mid: 0, high: 0 })

    queue.speak('Hello.')
    await settle()
    audioContext.inputLevel = 0.1
    audioContext.spectrumValue = 128

    const levels = queue.readLevels()
    expect(levels.level).toBeCloseTo(0.32)
    expect(levels.low).toBeCloseTo(128 / 255)
  })
})
