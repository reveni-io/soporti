import { describe, it, expect } from 'vitest'
import {
  MOUTH_SHAPES,
  analyseSpeech,
  blinkWeight,
  expressionFor,
  headPose,
  initialFace,
  nextBlinkGap,
  smoothMouth,
  stepFace,
  targetMouth,
} from './lip-sync.js'

const SAMPLE_RATE = 48_000
const BINS = 512

function spectrum(bands) {
  const data = new Uint8Array(BINS)
  const binHz = SAMPLE_RATE / 2 / BINS
  for (const [fromHz, toHz, value] of bands) {
    for (let bin = Math.floor(fromHz / binHz); bin < Math.ceil(toHz / binHz); bin++) data[bin] = value
  }

  return data
}

describe('analyseSpeech', () => {
  it('reads silence as zero', () => {
    const silent = { frequencyData: new Uint8Array(BINS), samples: new Float32Array(BINS), sampleRate: SAMPLE_RATE }

    expect(analyseSpeech(silent)).toEqual({ level: 0, low: 0, mid: 0, high: 0 })
  })

  it('opens with the loudness of the waveform and measures the energy of each band', () => {
    const result = analyseSpeech({
      frequencyData: spectrum([[150, 700, 255]]),
      samples: new Float32Array(BINS).fill(0.1),
      sampleRate: SAMPLE_RATE,
    })

    expect(result.level).toBeCloseTo(0.32)
    expect(result.low).toBeCloseTo(1, 1)
    expect(result.mid).toBeLessThan(0.05)
  })

  it('caps the level and ignores bands beyond the spectrum', () => {
    const result = analyseSpeech({
      frequencyData: new Uint8Array(4),
      samples: new Float32Array(4).fill(1),
      sampleRate: 1_000,
    })

    expect(result.level).toBe(1)
    expect(result.high).toBe(0)
  })
})

describe('targetMouth', () => {
  it('keeps the mouth closed in silence', () => {
    expect(targetMouth({ level: 0, low: 0, mid: 0, high: 0 })).toEqual({
      jawOpen: 0,
      mouthOpen: 0,
      mouthFunnel: 0,
      mouthWide: 0,
    })
  })

  it('rounds the lips on a dark vowel and spreads them on a bright one', () => {
    const round = targetMouth({ level: 0.5, low: 0.8, mid: 0.2, high: 0.05 })
    const wide = targetMouth({ level: 0.5, low: 0.2, mid: 0.8, high: 0.5 })

    expect(round.mouthFunnel).toBeGreaterThan(round.mouthWide)
    expect(wide.mouthWide).toBeGreaterThan(wide.mouthFunnel)
    expect(round.jawOpen).toBeGreaterThan(0.3)
  })
})

describe('smoothMouth', () => {
  it('opens faster than it closes', () => {
    const opened = smoothMouth({ jawOpen: 0 }, { jawOpen: 1 }, 20)
    const closed = smoothMouth({ jawOpen: 1 }, { jawOpen: 0 }, 20)

    expect(opened.jawOpen).toBeGreaterThan(1 - closed.jawOpen)
    expect(Object.keys(opened)).toEqual(MOUTH_SHAPES)
  })

  it('reaches the target after a long frame', () => {
    expect(smoothMouth({}, { mouthWide: 0.4 }, 1_000).mouthWide).toBe(0.4)
  })
})

describe('expressionFor', () => {
  it('rests in a friendly smile and blinks both eyes', () => {
    const face = expressionFor(false, {}, 0.7)

    expect(face.mouthSmile).toBeGreaterThan(0)
    expect(face.eyeBlinkLeft).toBe(0.7)
    expect(face.eyeBlinkRight).toBe(0.7)
  })

  it('relaxes the smile while the mouth is open', () => {
    const resting = expressionFor(false, {}, 0)
    const speaking = expressionFor(false, { jawOpen: 0.6, mouthOpen: 0.5 }, 0)

    expect(speaking.mouthStretch).toBeLessThan(resting.mouthStretch)
    expect(speaking.jawOpen).toBe(0.6)
  })

  it('raises the brows while thinking', () => {
    expect(expressionFor(true, {}, 0).browInnerUp).toBeGreaterThan(0)
  })

  it('lowers the brows and frees the lips again once it stops thinking', () => {
    const resting = expressionFor(false, {}, 0)

    expect(resting.browInnerUp).toBe(0)
    expect(resting.mouthClose).toBe(0)
    expect(expressionFor(true, {}, 0).mouthLowerDown).toBe(0)
  })
})

describe('blinks', () => {
  it('closes and reopens the eyes within a blink', () => {
    expect(blinkWeight(-1)).toBe(0)
    expect(blinkWeight(75)).toBeCloseTo(1, 2)
    expect(blinkWeight(400)).toBe(0)
  })

  it('waits a few seconds between blinks', () => {
    expect(nextBlinkGap(() => 0)).toBe(2200)
    expect(nextBlinkGap(() => 1)).toBe(6000)
  })
})

describe('headPose', () => {
  it('sways gently at rest', () => {
    const pose = headPose(1.3)

    expect(Math.abs(pose.yaw)).toBeLessThan(0.1)
    expect(Math.abs(pose.pitch)).toBeLessThan(0.05)
  })

  it('tilts the head while thinking', () => {
    expect(headPose(0, { isThinking: true })).toEqual({ pitch: -0.05, yaw: 0.07, roll: 0.04 })
  })

  it('nods more when speaking louder', () => {
    const quiet = headPose(0.25, { level: 0 })
    const loud = headPose(0.25, { level: 1 })

    expect(loud.pitch).not.toBe(quiet.pitch)
  })
})

describe('stepFace', () => {
  it('moves the mouth with the speech and keeps the head swaying', () => {
    const face = initialFace(0, () => 0.5)

    const step = stepFace(face, { now: 40, levels: { level: 0.5, low: 0.2, mid: 0.6, high: 0.3 }, isThinking: false })

    expect(step.weights.jawOpen).toBeGreaterThan(0)
    expect(step.face.lastFrameAt).toBe(40)
    expect(step.pose).toEqual(headPose(0.04, { level: 0.5, isThinking: false }))
  })

  it('blinks when the time comes and schedules the next blink', () => {
    const face = initialFace(0, () => 0)
    const silent = { level: 0, low: 0, mid: 0, high: 0 }

    const blinking = stepFace(face, { now: 2200, levels: silent, isThinking: false, random: () => 0 })
    const halfway = stepFace(blinking.face, { now: 2275, levels: silent, isThinking: false })

    expect(blinking.face.blinkStartedAt).toBe(2200)
    expect(blinking.face.nextBlinkAt).toBe(4400)
    expect(halfway.weights.eyeBlinkLeft).toBeCloseTo(1, 2)
  })
})
