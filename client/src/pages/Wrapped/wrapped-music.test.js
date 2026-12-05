import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createWrappedMusic } from './wrapped-music.js'

function audioParam() {
  return {
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  }
}

function audioNode(extra = {}) {
  return { connect: vi.fn(target => target), start: vi.fn(), stop: vi.fn(), ...extra }
}

class FakeAudioContext {
  static instances = []

  constructor() {
    this.currentTime = 0
    this.sampleRate = 8000
    this.destination = {}
    this.oscillators = []
    this.sources = []
    this.gains = []
    this.resume = vi.fn()
    this.close = vi.fn()
    FakeAudioContext.instances.push(this)
  }

  createOscillator() {
    const oscillator = audioNode({ frequency: audioParam(), type: 'sine' })
    this.oscillators.push(oscillator)
    return oscillator
  }

  createGain() {
    const gain = audioNode({ gain: audioParam() })
    this.gains.push(gain)
    return gain
  }

  createBiquadFilter() {
    return audioNode({ frequency: audioParam(), type: 'lowpass' })
  }

  createDynamicsCompressor() {
    return audioNode()
  }

  createBufferSource() {
    const source = audioNode({ buffer: null })
    this.sources.push(source)
    return source
  }

  createBuffer(_channels, length) {
    const samples = new Float32Array(length)
    return { getChannelData: () => samples }
  }
}

function startsAt(oscillator, hertz) {
  return oscillator.frequency.setValueAtTime.mock.calls.some(([value]) => Math.abs(value - hertz) < 0.01)
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeAudioContext.instances = []
  window.AudioContext = FakeAudioContext
})

afterEach(() => {
  vi.useRealTimers()
  delete window.AudioContext
})

describe('createWrappedMusic', () => {
  it('does nothing when the browser has no web audio', () => {
    delete window.AudioContext
    const music = createWrappedMusic()

    expect(() => {
      music.start()
      music.setMuted(true)
      music.stop()
    }).not.toThrow()
    expect(FakeAudioContext.instances).toHaveLength(0)
  })

  it('opens with pads and an arpeggio, then brings in the drums and the bass', () => {
    const music = createWrappedMusic()
    music.start()
    const context = FakeAudioContext.instances[0]

    expect(context.resume).toHaveBeenCalledTimes(1)
    expect(context.oscillators).toHaveLength(4)
    expect(context.oscillators.some(oscillator => startsAt(oscillator, 150))).toBe(false)
    expect(context.sources).toHaveLength(0)

    context.currentTime = 5
    vi.advanceTimersByTime(25)

    expect(context.oscillators.some(oscillator => startsAt(oscillator, 150))).toBe(true)
    expect(context.oscillators.some(oscillator => startsAt(oscillator, 130.81))).toBe(true)
    expect(context.sources.length).toBeGreaterThan(0)
  })

  it('fades the music in and ramps it down when muted and back up when unmuted', () => {
    const music = createWrappedMusic()
    music.start()
    const master = FakeAudioContext.instances[0].gains[1]

    expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.22, 1.5)

    music.setMuted(true)
    music.setMuted(false)

    expect(master.gain.setTargetAtTime.mock.calls.map(([level]) => level)).toEqual([0, 0.22])
  })

  it('starts silent when it was muted before starting', () => {
    const music = createWrappedMusic()
    music.setMuted(true)
    music.start()

    expect(FakeAudioContext.instances[0].gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.5)
  })

  it('keeps a single audio context when started twice', () => {
    const music = createWrappedMusic()
    music.start()
    music.start()

    expect(FakeAudioContext.instances).toHaveLength(1)
  })

  it('stops scheduling and closes the audio context after the fade out', () => {
    const music = createWrappedMusic()
    music.start()
    const context = FakeAudioContext.instances[0]
    const scheduled = context.oscillators.length

    music.stop()
    context.currentTime = 10
    vi.advanceTimersByTime(600)

    expect(context.close).toHaveBeenCalledTimes(1)
    expect(context.oscillators).toHaveLength(scheduled)
  })
})
