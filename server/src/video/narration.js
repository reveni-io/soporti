import { fromTimeSteps, layOutScenes, msToTimeSteps, roundTime, toTimeSteps } from './scenes.js'
import { MAX_NARRATION_LENGTH } from '../constants.js'
import { capText } from '../integrations/text.js'

export const NARRATION_WORDS_PER_SECOND = 2.6

const MIN_FITTED_SCENE_SECONDS = 1.5
const VOICE_LEAD_IN_MS = 300
const WORD_RE = /\S+/g

function sum(values) {
  return values.reduce((total, value) => total + value, 0)
}

export function isNarrated(brief) {
  return brief.voiceover === true
}

export function estimateNarrationSeconds(text) {
  const words = text.match(WORD_RE)?.length ?? 0

  return roundTime(words / NARRATION_WORDS_PER_SECOND)
}

export function capNarrations(scenes) {
  return scenes.map(scene => ({ ...scene, narration: capText(scene.narration.trim(), MAX_NARRATION_LENGTH) }))
}

function shareOut(total, weights) {
  const weightSum = sum(weights)
  const exact = weights.map(weight => (total * weight) / weightSum)
  const parts = exact.map(Math.floor)
  const remainders = exact.map((value, index) => ({ index, rest: value - parts[index] }))
  const rounded = remainders.sort((a, b) => b.rest - a.rest).slice(0, total - sum(parts))
  const extra = new Set(rounded.map(item => item.index))

  return parts.map((part, index) => (extra.has(index) ? part + 1 : part))
}

export function fitNarrations(scenes) {
  const lengths = scenes.map(scene => toTimeSteps(scene.end - scene.start))
  const needs = scenes.map(scene => toTimeSteps(estimateNarrationSeconds(scene.narration)))
  const floor = toTimeSteps(MIN_FITTED_SCENE_SECONDS)
  const deficits = lengths.map((length, index) => Math.max(needs[index] - length, 0))
  const spares = lengths.map((length, index) => Math.max(length - Math.max(needs[index], floor), 0))
  const moved = Math.min(sum(deficits), sum(spares))

  if (moved === 0) return scenes

  const gains = shareOut(moved, deficits)
  const losses = shareOut(moved, spares)

  return layOutScenes(
    scenes,
    lengths.map((length, index) => length + gains[index] - losses[index])
  )
}

function narrationSteps(scene, durationsMs) {
  const durationMs = durationsMs.get(scene.id)

  if (durationMs === undefined) return toTimeSteps(estimateNarrationSeconds(scene.narration))

  return msToTimeSteps(durationMs)
}

function isLongNarration(scene, durationsMs) {
  return narrationSteps(scene, durationsMs) > toTimeSteps(scene.end - scene.start)
}

export function findLongNarrations(scenes, durationsMs = new Map()) {
  return scenes.flatMap((scene, index) => {
    return isLongNarration(scene, durationsMs) ? [`${index + 1}. ${scene.title}`] : []
  })
}

function voicedSteps(scene, durationsMs) {
  const length = toTimeSteps(scene.end - scene.start)
  const durationMs = durationsMs.get(scene.id)

  if (durationMs === undefined || msToTimeSteps(durationMs) <= length) return length

  return msToTimeSteps(VOICE_LEAD_IN_MS + durationMs)
}

export function fitScenesToVoice(storyboard, durationsMs) {
  const steps = storyboard.scenes.map(scene => voicedSteps(scene, durationsMs))
  const lengthened = storyboard.scenes.filter((scene, index) => steps[index] > toTimeSteps(scene.end - scene.start))

  if (lengthened.length === 0) return { storyboard, lengthened: [] }

  const scenes = layOutScenes(storyboard.scenes, steps)

  return {
    storyboard: { ...storyboard, durationSeconds: scenes.at(-1).end, scenes },
    lengthened: lengthened.map(scene => scene.title),
  }
}

export function withNarrationSeconds(storyboard, durationsMs = new Map()) {
  const scenes = storyboard.scenes.map(scene => {
    return { ...scene, narrationSeconds: fromTimeSteps(narrationSteps(scene, durationsMs)) }
  })

  return { ...storyboard, scenes }
}
