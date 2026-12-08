import { analyseSpeech } from './lip-sync.js'
import { createPcmCollector, readSampleRate } from './pcm-stream.js'

const ANALYSER_FFT_SIZE = 1024
const ANALYSER_SMOOTHING = 0.4
const SILENT_LEVELS = Object.freeze({ level: 0, low: 0, mid: 0, high: 0 })
const ABORT_ERROR = 'AbortError'
const MIN_BUFFER_SECONDS = 0.1
const START_LEAD_SECONDS = 0.05
const CUT_OFF_MESSAGE = 'The spoken answer was cut off. Check your connection.'

export function createSpeechQueue({ audioContext, synthesize, onSpeak, onIdle, onError }) {
  const analyser = audioContext.createAnalyser()
  analyser.fftSize = ANALYSER_FFT_SIZE
  analyser.smoothingTimeConstant = ANALYSER_SMOOTHING
  analyser.connect(audioContext.destination)
  const frequencyData = new Uint8Array(analyser.frequencyBinCount)
  const samples = new Float32Array(analyser.fftSize)
  const sources = new Set()
  const controllers = new Set()
  let pending = []
  let generation = 0
  let isDraining = false
  let playhead = 0
  let wake = null

  function notify() {
    wake?.()
    wake = null
  }

  function nextChange() {
    return new Promise(resolve => {
      wake = resolve
    })
  }

  function handleEnded(source) {
    sources.delete(source)
    if (sources.size === 0) notify()
  }

  function schedule(chunk, sampleRate) {
    const buffer = audioContext.createBuffer(1, chunk.length, sampleRate)
    buffer.copyToChannel(chunk, 0)
    const source = audioContext.createBufferSource()
    source.buffer = buffer
    source.connect(analyser)
    source.onended = () => handleEnded(source)

    const startAt = Math.max(audioContext.currentTime + START_LEAD_SECONDS, playhead)
    source.start(startAt)
    playhead = startAt + buffer.duration
    sources.add(source)
  }

  async function streamItem(item, turn) {
    const response = await item.response
    const sampleRate = readSampleRate(response.headers.get('Content-Type'))
    const collector = createPcmCollector(sampleRate * MIN_BUFFER_SECONDS)
    const reader = response.body.getReader()
    let isSpeaking = false

    function play(chunk) {
      if (!chunk || turn !== generation) return

      schedule(chunk, sampleRate)
      if (isSpeaking) return

      isSpeaking = true
      onSpeak(item.text)
    }

    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      if (turn !== generation) return
      play(collector.push(read.value))
    }
    play(collector.flush())
  }

  async function playSafely(item, turn) {
    try {
      await streamItem(item, turn)
    } catch (err) {
      if (err.name === ABORT_ERROR || turn !== generation) return
      onError(err instanceof TypeError ? new Error(CUT_OFF_MESSAGE) : err)
    } finally {
      controllers.delete(item.controller)
    }
  }

  async function drain(turn) {
    isDraining = true
    while (turn === generation && (pending.length > 0 || sources.size > 0)) {
      if (pending.length > 0) await playSafely(pending.shift(), turn)
      else await nextChange()
    }
    if (turn !== generation) return

    isDraining = false
    onIdle()
  }

  return {
    speak(text) {
      const controller = new AbortController()
      controllers.add(controller)
      const response = synthesize(text, controller.signal)
      response.catch(() => {})
      pending.push({ text, response, controller })
      notify()
      if (!isDraining) drain(generation)
    },
    stop() {
      generation += 1
      pending = []
      controllers.forEach(controller => controller.abort())
      controllers.clear()
      sources.forEach(source => {
        source.onended = null
        source.stop()
      })
      sources.clear()
      playhead = 0
      isDraining = false
      notify()
    },
    isBusy() {
      return isDraining || pending.length > 0 || sources.size > 0
    },
    readLevels() {
      if (sources.size === 0) return SILENT_LEVELS

      analyser.getByteFrequencyData(frequencyData)
      analyser.getFloatTimeDomainData(samples)
      return analyseSpeech({ frequencyData, samples, sampleRate: audioContext.sampleRate })
    },
  }
}
