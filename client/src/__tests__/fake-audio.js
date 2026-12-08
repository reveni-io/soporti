import { vi } from 'vitest'

class FakeAnalyser {
  constructor(context) {
    this.context = context
    this.fftSize = 2048
    this.smoothingTimeConstant = 0.8
    this.connect = vi.fn()
    this.disconnect = vi.fn()
  }

  get frequencyBinCount() {
    return this.fftSize / 2
  }

  getFloatTimeDomainData(samples) {
    samples.fill(this.context.inputLevel)
  }

  getByteFrequencyData(bins) {
    bins.fill(this.context.spectrumValue)
  }
}

class FakeAudioBuffer {
  constructor(length, sampleRate) {
    this.length = length
    this.sampleRate = sampleRate
    this.duration = length / sampleRate
    this.copyToChannel = vi.fn()
  }
}

class FakeBufferSource {
  constructor() {
    this.buffer = null
    this.connect = vi.fn()
    this.start = vi.fn()
    this.stop = vi.fn()
    this.onended = null
  }

  finish() {
    this.onended?.()
  }
}

export class FakeAudioContext {
  static instances = []

  constructor() {
    this.sampleRate = 48_000
    this.currentTime = 0
    this.destination = { kind: 'destination' }
    this.inputLevel = 0
    this.spectrumValue = 0
    this.sources = []
    this.resume = vi.fn(() => Promise.resolve())
    this.close = vi.fn(() => Promise.resolve())
    this.streamSource = { connect: vi.fn(), disconnect: vi.fn() }
    FakeAudioContext.instances.push(this)
  }

  createAnalyser() {
    return new FakeAnalyser(this)
  }

  createMediaStreamSource() {
    return this.streamSource
  }

  createBuffer(_channels, length, sampleRate) {
    return new FakeAudioBuffer(length, sampleRate)
  }

  createBufferSource() {
    const source = new FakeBufferSource()
    this.sources.push(source)
    return source
  }
}

export class FakeMediaRecorder {
  static instances = []
  static supportedTypes = ['audio/webm;codecs=opus', 'audio/webm']

  static isTypeSupported(type) {
    return FakeMediaRecorder.supportedTypes.includes(type)
  }

  constructor(stream, options) {
    this.stream = stream
    this.mimeType = options?.mimeType ?? ''
    this.state = 'inactive'
    this.ondataavailable = null
    this.onstop = null
    FakeMediaRecorder.instances.push(this)
  }

  start() {
    this.state = 'recording'
  }

  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) })
    this.onstop?.()
  }
}

export function createFakeStream() {
  const track = { stop: vi.fn() }
  return { track, getTracks: () => [track] }
}

export function installFakeAudio() {
  FakeAudioContext.instances = []
  FakeMediaRecorder.instances = []
  const stream = createFakeStream()
  const getUserMedia = vi.fn(() => Promise.resolve(stream))
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } })

  return { stream, getUserMedia }
}
