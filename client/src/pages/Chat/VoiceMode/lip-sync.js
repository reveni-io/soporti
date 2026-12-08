const LOW_BAND_HZ = [150, 700]
const MID_BAND_HZ = [700, 2200]
const HIGH_BAND_HZ = [2200, 6000]
const BYTE_MAX = 255
const LEVEL_GATE = 0.06
const LEVEL_RANGE = 0.5
const OPEN_CURVE = 0.8
const ATTACK_MS = 45
const RELEASE_MS = 110
const EPSILON = 1e-6

const SPEAKING_JAW = 0.6
const SPEAKING_LIPS = 0.55
const ROUND_LIPS = 0.85
const WIDE_LIPS = 0.7

const RESTING_FACE = { mouthStretch: 0.3, mouthUpperUp: 0.18, mouthLowerDown: 0.1, mouthSmile: 0.18 }
const THINKING_FACE = { browInnerUp: 0.35, mouthSmile: 0.08, mouthClose: 0.3 }
const NEUTRAL_FACE = Object.fromEntries(
  [...Object.keys(RESTING_FACE), ...Object.keys(THINKING_FACE)].map(shape => [shape, 0])
)

const RMS_GAIN = 3.2
const SPEAKING_STRETCH_RELEASE = 1
const SPEAKING_UPPER_LIP_RELEASE = 0.5
const HIGH_BAND_WIDENING = 0.5

const HEAD_SWAY = {
  pitch: [
    [0.025, 0.7],
    [0.012, 1.9],
  ],
  yaw: [
    [0.06, 0.45],
    [0.02, 1.3],
  ],
  roll: [[0.02, 0.38]],
}
const NOD_AMPLITUDE = 0.07
const NOD_SPEED = 6.5
const THINKING_TILT = { pitch: -0.05, yaw: 0.07, roll: 0.04 }

const BLINK_MS = 150
const MS_PER_SECOND = 1000
const BLINK_GAP_MIN_MS = 2200
const BLINK_GAP_SPREAD_MS = 3800

export const MOUTH_SHAPES = ['jawOpen', 'mouthOpen', 'mouthFunnel', 'mouthWide']

function clamp01(value) {
  return Math.min(1, Math.max(0, value))
}

function bandAverage(frequencyData, binHz, [fromHz, toHz]) {
  const from = Math.max(0, Math.floor(fromHz / binHz))
  const to = Math.min(frequencyData.length, Math.ceil(toHz / binHz))
  if (to <= from) return 0

  let sum = 0
  for (let index = from; index < to; index++) sum += frequencyData[index]

  return sum / (to - from) / BYTE_MAX
}

function rootMeanSquare(samples) {
  let sum = 0
  for (const sample of samples) sum += sample * sample

  return Math.sqrt(sum / samples.length)
}

export function analyseSpeech({ frequencyData, samples, sampleRate }) {
  const binHz = sampleRate / 2 / frequencyData.length

  return {
    level: clamp01(rootMeanSquare(samples) * RMS_GAIN),
    low: bandAverage(frequencyData, binHz, LOW_BAND_HZ),
    mid: bandAverage(frequencyData, binHz, MID_BAND_HZ),
    high: bandAverage(frequencyData, binHz, HIGH_BAND_HZ),
  }
}

export function targetMouth({ level, low, mid, high }) {
  const openness = clamp01((level - LEVEL_GATE) / LEVEL_RANGE) ** OPEN_CURVE
  const total = low + mid + high + EPSILON
  const roundness = clamp01((low - mid) / total)
  const wideness = clamp01((mid + high * HIGH_BAND_WIDENING - low) / total)

  return {
    jawOpen: SPEAKING_JAW * openness,
    mouthOpen: SPEAKING_LIPS * openness,
    mouthFunnel: ROUND_LIPS * roundness * openness,
    mouthWide: WIDE_LIPS * wideness * openness,
  }
}

export function smoothMouth(previous, target, elapsedMs) {
  const next = {}
  for (const shape of MOUTH_SHAPES) {
    const from = previous[shape] ?? 0
    const to = target[shape] ?? 0
    const time = to > from ? ATTACK_MS : RELEASE_MS
    next[shape] = from + (to - from) * clamp01(elapsedMs / time)
  }

  return next
}

export function expressionFor(isThinking, mouth, blink) {
  const base = isThinking ? THINKING_FACE : RESTING_FACE
  const speaking = Math.max(mouth.jawOpen ?? 0, mouth.mouthOpen ?? 0)

  return {
    ...NEUTRAL_FACE,
    ...base,
    mouthStretch: (base.mouthStretch ?? 0) * (1 - speaking * SPEAKING_STRETCH_RELEASE),
    mouthUpperUp: (base.mouthUpperUp ?? 0) * (1 - speaking * SPEAKING_UPPER_LIP_RELEASE),
    ...mouth,
    eyeBlinkLeft: blink,
    eyeBlinkRight: blink,
  }
}

export function nextBlinkGap(random = Math.random) {
  return BLINK_GAP_MIN_MS + random() * BLINK_GAP_SPREAD_MS
}

export function blinkWeight(msSinceBlinkStart) {
  if (msSinceBlinkStart < 0 || msSinceBlinkStart > BLINK_MS) return 0

  return Math.sin((msSinceBlinkStart / BLINK_MS) * Math.PI)
}

function sway(oscillators, seconds) {
  return oscillators.reduce((sum, [amplitude, speed]) => sum + amplitude * Math.sin(seconds * speed), 0)
}

export function headPose(seconds, { level = 0, isThinking = false } = {}) {
  const tilt = isThinking ? 1 : 0

  return {
    pitch:
      sway(HEAD_SWAY.pitch, seconds) +
      level * NOD_AMPLITUDE * Math.sin(seconds * NOD_SPEED) +
      tilt * THINKING_TILT.pitch,
    yaw: sway(HEAD_SWAY.yaw, seconds) + tilt * THINKING_TILT.yaw,
    roll: sway(HEAD_SWAY.roll, seconds) + tilt * THINKING_TILT.roll,
  }
}

export function initialFace(now, random = Math.random) {
  return { mouth: {}, lastFrameAt: now, nextBlinkAt: now + nextBlinkGap(random), blinkStartedAt: -Infinity }
}

export function stepFace(face, { now, levels, isThinking, random = Math.random }) {
  const elapsedMs = Math.max(0, now - face.lastFrameAt)
  const mouth = smoothMouth(face.mouth, targetMouth(levels), elapsedMs)
  const blinks = now >= face.nextBlinkAt
  const blinkStartedAt = blinks ? now : face.blinkStartedAt
  const nextBlinkAt = blinks ? now + nextBlinkGap(random) : face.nextBlinkAt

  return {
    face: { mouth, lastFrameAt: now, nextBlinkAt, blinkStartedAt },
    weights: expressionFor(isThinking, mouth, blinkWeight(now - blinkStartedAt)),
    pose: headPose(now / MS_PER_SECOND, { level: levels.level, isThinking }),
  }
}
