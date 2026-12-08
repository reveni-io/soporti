import { describe, it, expect } from 'vitest'
import {
  VOICE_ACTIVITY_END,
  VOICE_ACTIVITY_RESTART,
  VOICE_ACTIVITY_START,
  initialVoiceActivity,
  speechThreshold,
  stepVoiceActivity,
} from './voice-activity.js'

const FRAME_MS = 50
const LOUD = 0.2
const QUIET = 0.001

function run(state, level, frames) {
  const events = []
  let current = state
  for (let frame = 0; frame < frames; frame++) {
    const step = stepVoiceActivity(current, { level, elapsedMs: FRAME_MS })
    current = step.state
    if (step.event) events.push(step.event)
  }

  return { state: current, events }
}

describe('stepVoiceActivity', () => {
  it('ignores a short click', () => {
    const { events, state } = run(initialVoiceActivity(), LOUD, 2)

    expect(events).toEqual([])
    expect(state.isSpeaking).toBe(false)
  })

  it('starts an utterance after a sustained voice', () => {
    const { events, state } = run(initialVoiceActivity(), LOUD, 4)

    expect(events).toEqual([VOICE_ACTIVITY_START])
    expect(state.isSpeaking).toBe(true)
  })

  it('keeps the utterance open through a short pause', () => {
    const speaking = run(initialVoiceActivity(), LOUD, 4).state

    const { events } = run(run(speaking, QUIET, 10).state, LOUD, 4)

    expect(events).toEqual([])
  })

  it('ends the utterance after a second of silence', () => {
    const speaking = run(initialVoiceActivity(), LOUD, 4).state

    const { events, state } = run(speaking, QUIET, 20)

    expect(events).toEqual([VOICE_ACTIVITY_END])
    expect(state.isSpeaking).toBe(false)
  })

  it('ends an utterance that runs too long', () => {
    const speaking = run(initialVoiceActivity(), LOUD, 4).state

    const { events } = run(speaking, LOUD, 45_000 / FRAME_MS)

    expect(events[0]).toBe(VOICE_ACTIVITY_END)
  })

  it('asks for a fresh recording after a long silence', () => {
    const { events } = run(initialVoiceActivity(), QUIET, 30_000 / FRAME_MS)

    expect(events).toEqual([VOICE_ACTIVITY_RESTART])
  })

  it('raises the threshold in a noisy room so the noise does not count as speech', () => {
    const { state, events } = run(initialVoiceActivity(), 0.015, 200)

    expect(events.filter(event => event === VOICE_ACTIVITY_START)).toEqual([])
    expect(speechThreshold(state.noiseFloor)).toBeGreaterThan(0.018)
  })
})
