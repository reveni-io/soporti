const SECONDS_PER_MINUTE = 60
const MS_PER_SECOND = 1000
const BEATS_PER_MINUTE = 104
const STEPS_PER_BEAT = 4
const STEPS_PER_BAR = 16
const SECONDS_PER_STEP = SECONDS_PER_MINUTE / BEATS_PER_MINUTE / STEPS_PER_BEAT
const INTRO_STEPS = STEPS_PER_BAR * 2
const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_S = 0.12
const MASTER_LEVEL = 0.22
const FADE_IN_S = 1.5
const FADE_OUT_S = 0.6
const FADE_OUT_TIME_CONSTANT_S = 0.2
const MUTE_TIME_CONSTANT_S = 0.08
const SILENCE = 0.0001
const NOTE_TAIL_S = 0.05
const A4_MIDI = 69
const A4_HZ = 440
const OCTAVE = 12
const NOISE_RANGE = 2
const OFFBEAT_STEP = 2
const ARPEGGIO_EVERY = 2
const BASS_STEPS = [0, 3, 6, 8, 11, 14]
const ARPEGGIO = [0, 2, 1, 3, 2, 1, 3, 2]

const PROGRESSION = [
  { root: 45, chord: [57, 60, 64, 69] },
  { root: 41, chord: [53, 57, 60, 65] },
  { root: 48, chord: [55, 60, 64, 67] },
  { root: 43, chord: [55, 59, 62, 67] },
]

const VOICES = {
  bass: { wave: 'triangle', cutoff: 700, level: 0.3, attack: 0.01, seconds: 0.26 },
  arpeggio: { wave: 'square', cutoff: 2400, level: 0.045, attack: 0.005, seconds: 0.18 },
  pad: { wave: 'sawtooth', cutoff: 900, level: 0.03, attack: 0.4, seconds: SECONDS_PER_STEP * STEPS_PER_BAR },
}

const KICK = { startHz: 150, endHz: 45, sweepS: 0.12, level: 0.8, decayS: 0.32 }
const HAT = { cutoffHz: 7000, level: 0.1, decayS: 0.05, noiseS: 0.2 }

const SILENT_MUSIC = { start() {}, stop() {}, setMuted() {} }

function midiToHz(midi) {
  return A4_HZ * 2 ** ((midi - A4_MIDI) / OCTAVE)
}

function envelope(param, { time, level, attack, release }) {
  param.setValueAtTime(SILENCE, time)
  param.exponentialRampToValueAtTime(level, time + attack)
  param.exponentialRampToValueAtTime(SILENCE, time + release)
}

function playNote(engine, { midi, time, voice }) {
  const { context, bus } = engine
  const oscillator = context.createOscillator()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()

  oscillator.type = voice.wave
  oscillator.frequency.setValueAtTime(midiToHz(midi), time)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(voice.cutoff, time)
  envelope(gain.gain, { time, level: voice.level, attack: voice.attack, release: voice.seconds })

  oscillator.connect(filter).connect(gain).connect(bus)
  oscillator.start(time)
  oscillator.stop(time + voice.seconds + NOTE_TAIL_S)
}

function playKick({ context, bus }, time) {
  const oscillator = context.createOscillator()
  const gain = context.createGain()

  oscillator.frequency.setValueAtTime(KICK.startHz, time)
  oscillator.frequency.exponentialRampToValueAtTime(KICK.endHz, time + KICK.sweepS)
  gain.gain.setValueAtTime(KICK.level, time)
  gain.gain.exponentialRampToValueAtTime(SILENCE, time + KICK.decayS)

  oscillator.connect(gain).connect(bus)
  oscillator.start(time)
  oscillator.stop(time + KICK.decayS)
}

function playHat({ context, bus, noise }, time) {
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()

  source.buffer = noise
  filter.type = 'highpass'
  filter.frequency.setValueAtTime(HAT.cutoffHz, time)
  gain.gain.setValueAtTime(HAT.level, time)
  gain.gain.exponentialRampToValueAtTime(SILENCE, time + HAT.decayS)

  source.connect(filter).connect(gain).connect(bus)
  source.start(time)
  source.stop(time + HAT.decayS)
}

function playPad(engine, bar, time) {
  for (const midi of bar.chord.slice(0, -1)) playNote(engine, { midi, time, voice: VOICES.pad })
}

function playDrums(engine, beat, time) {
  if (beat % STEPS_PER_BEAT === 0) playKick(engine, time)
  if (beat % STEPS_PER_BEAT === OFFBEAT_STEP) playHat(engine, time)
}

function scheduleStep(engine, step, time) {
  const bar = PROGRESSION[Math.floor(step / STEPS_PER_BAR) % PROGRESSION.length]
  const beat = step % STEPS_PER_BAR

  if (beat === 0) playPad(engine, bar, time)
  if (beat % ARPEGGIO_EVERY === 0) {
    const midi = bar.chord[ARPEGGIO[beat / ARPEGGIO_EVERY]] + OCTAVE
    playNote(engine, { midi, time, voice: VOICES.arpeggio })
  }
  if (step < INTRO_STEPS) return

  playDrums(engine, beat, time)
  if (BASS_STEPS.includes(beat)) playNote(engine, { midi: bar.root, time, voice: VOICES.bass })
}

function fillSchedule(engine) {
  while (engine.nextTime < engine.context.currentTime + SCHEDULE_AHEAD_S) {
    scheduleStep(engine, engine.step, engine.nextTime)
    engine.step += 1
    engine.nextTime += SECONDS_PER_STEP
  }
}

function createNoise(context) {
  const length = Math.floor(context.sampleRate * HAT.noiseS)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const samples = buffer.getChannelData(0)

  for (let index = 0; index < length; index += 1) samples[index] = 1 - Math.random() * NOISE_RANGE

  return buffer
}

function createEngine(AudioContextClass, isMuted) {
  const context = new AudioContextClass()
  const bus = context.createGain()
  const compressor = context.createDynamicsCompressor()
  const master = context.createGain()
  const now = context.currentTime

  bus.connect(compressor).connect(master).connect(context.destination)
  master.gain.setValueAtTime(SILENCE, now)
  master.gain.linearRampToValueAtTime(isMuted ? 0 : MASTER_LEVEL, now + FADE_IN_S)

  return { context, bus, master, noise: createNoise(context), step: 0, nextTime: now, timer: null }
}

export function createWrappedMusic() {
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext
  if (!AudioContextClass) return SILENT_MUSIC

  let engine = null
  let isMuted = false

  function start() {
    if (engine) return

    engine = createEngine(AudioContextClass, isMuted)
    engine.context.resume()
    fillSchedule(engine)
    engine.timer = setInterval(() => fillSchedule(engine), LOOKAHEAD_MS)
  }

  function stop() {
    if (!engine) return

    const stopping = engine
    engine = null
    clearInterval(stopping.timer)
    stopping.master.gain.setTargetAtTime(0, stopping.context.currentTime, FADE_OUT_TIME_CONSTANT_S)
    setTimeout(() => stopping.context.close(), FADE_OUT_S * MS_PER_SECOND)
  }

  function setMuted(nextMuted) {
    isMuted = nextMuted
    if (!engine) return

    engine.master.gain.cancelScheduledValues(engine.context.currentTime)
    engine.master.gain.setTargetAtTime(isMuted ? 0 : MASTER_LEVEL, engine.context.currentTime, MUTE_TIME_CONSTANT_S)
  }

  return { start, stop, setMuted }
}
