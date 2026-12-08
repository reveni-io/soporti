import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FakeMediaRecorder, createFakeStream, installFakeAudio } from '../../../__tests__/fake-audio.js'
import { startUtteranceRecorder } from './utterance-recorder.js'

const LOUD = 0.2
const QUIET = 0.001

let level = QUIET

beforeEach(() => {
  vi.useFakeTimers()
  installFakeAudio()
  level = QUIET
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function start(overrides = {}) {
  const callbacks = { onSpeechStart: vi.fn(), onUtterance: vi.fn(), ...overrides }
  const recorder = startUtteranceRecorder({ stream: createFakeStream(), readLevel: () => level, ...callbacks })

  return { recorder, ...callbacks }
}

describe('startUtteranceRecorder', () => {
  it('records in the best format the browser supports', () => {
    start()

    expect(FakeMediaRecorder.instances).toHaveLength(1)
    expect(FakeMediaRecorder.instances[0].mimeType).toBe('audio/webm;codecs=opus')
    expect(FakeMediaRecorder.instances[0].state).toBe('recording')
  })

  it('delivers the recording once the person stops talking', () => {
    const { onSpeechStart, onUtterance } = start()

    level = LOUD
    vi.advanceTimersByTime(500)
    level = QUIET
    vi.advanceTimersByTime(1500)

    expect(onSpeechStart).toHaveBeenCalledTimes(1)
    expect(onUtterance).toHaveBeenCalledTimes(1)
    const [audio] = onUtterance.mock.calls[0]
    expect(audio).toBeInstanceOf(Blob)
    expect(audio.type).toBe('audio/webm;codecs=opus')
  })

  it('keeps waiting while nobody talks and starts a fresh recording after a long silence', () => {
    const { onUtterance } = start()

    vi.advanceTimersByTime(31_000)

    expect(onUtterance).not.toHaveBeenCalled()
    expect(FakeMediaRecorder.instances).toHaveLength(2)
    expect(FakeMediaRecorder.instances[0].state).toBe('inactive')
  })

  it('discards the recording when stopped early', () => {
    const { recorder, onUtterance } = start()

    level = LOUD
    vi.advanceTimersByTime(500)
    recorder.stop()
    vi.advanceTimersByTime(2000)

    expect(onUtterance).not.toHaveBeenCalled()
    expect(FakeMediaRecorder.instances[0].state).toBe('inactive')
  })

  it('lets the browser pick a format when none of the preferred ones is supported', () => {
    FakeMediaRecorder.supportedTypes = []

    start()

    expect(FakeMediaRecorder.instances[0].mimeType).toBe('')
    FakeMediaRecorder.supportedTypes = ['audio/webm;codecs=opus', 'audio/webm']
  })

  it('labels a recording without a type as webm', () => {
    FakeMediaRecorder.supportedTypes = []
    const { onUtterance } = start()

    level = LOUD
    vi.advanceTimersByTime(500)
    level = QUIET
    vi.advanceTimersByTime(1500)

    expect(onUtterance.mock.calls[0][0].type).toBe('audio/webm')
    FakeMediaRecorder.supportedTypes = ['audio/webm;codecs=opus', 'audio/webm']
  })
})
